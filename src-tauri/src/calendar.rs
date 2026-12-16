//! open-calendar: agendas, eventos, repetição, lembretes, tarefas no calendário e .ics (specs/012).
use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, TimeZone, Utc};
use rrule::{RRule, Tz, Unvalidated};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

pub const APP: &str = "open-calendar";
const MIN: i64 = 60_000;
const DIA: i64 = 24 * 60 * MIN;
const ADIAR: i64 = 10 * MIN;

type R<T> = rusqlite::Result<T>;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Agenda {
    pub id: i64,
    pub nome: String,
    pub cor: String,
    pub visivel: bool,
    pub url: Option<String>,
    pub atualizada_em: Option<i64>,
    pub erro: Option<String>,
}

/// Um evento como fica guardado (e como a tela edita).
#[derive(Serialize, Deserialize, Debug, Clone, Default, PartialEq)]
pub struct Evento {
    #[serde(default)]
    pub id: i64,
    pub agenda_id: i64,
    pub titulo: String,
    #[serde(default)]
    pub local: String,
    #[serde(default)]
    pub notas: String,
    pub inicio: i64,
    pub fim: i64,
    #[serde(default)]
    pub dia_inteiro: bool,
    #[serde(default)]
    pub regra: Option<String>,
    #[serde(default)]
    pub lembrete_min: Option<i64>,
    #[serde(default)]
    pub pai_id: Option<i64>,
    #[serde(default)]
    pub ocorrencia: Option<i64>,
}

/// Uma vez que o evento acontece, já com a data certa.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Ocorrencia {
    pub evento_id: i64,
    pub agenda_id: i64,
    pub cor: String,
    pub titulo: String,
    pub local: String,
    pub inicio: i64,
    pub fim: i64,
    pub dia_inteiro: bool,
    pub repete: bool,
    pub somente_leitura: bool,
    /// Chave da ocorrência: o início original dela na regra (ou o início do evento).
    pub ocorrencia: i64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct TarefaNoDia {
    pub id: i64,
    pub titulo: String,
    pub prazo: i64,
    pub com_hora: bool,
    pub lista: String,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Aviso {
    pub evento_id: i64,
    pub ocorrencia: i64,
    pub titulo: String,
    pub inicio: i64,
    pub dia_inteiro: bool,
    pub agenda: String,
    pub cor: String,
}

#[derive(Deserialize, Debug, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Alcance {
    Este,
    Seguintes,
    Todos,
}

// ---------- datas e regras ----------

fn local(ms: i64) -> DateTime<Local> {
    Local.timestamp_millis_opt(ms).earliest().unwrap_or_else(Local::now)
}

fn em_tz(ms: i64) -> DateTime<Tz> {
    local(ms).with_timezone(&Tz::LOCAL)
}

/// Confere se a regra é um RRULE que dá para expandir a partir de `inicio`.
pub fn regra_valida(regra: &str, inicio: i64) -> bool {
    regra.parse::<RRule<Unvalidated>>().ok().and_then(|r| r.build(em_tz(inicio)).ok()).is_some()
}

/// A regra termina antes de `ms`: tira UNTIL/COUNT e põe UNTIL em hora local.
pub fn com_fim(regra: &str, ms: i64) -> String {
    let mut partes: Vec<String> = regra
        .split(';')
        .filter(|p| !p.is_empty() && !p.starts_with("UNTIL=") && !p.starts_with("COUNT="))
        .map(String::from)
        .collect();
    partes.push(format!("UNTIL={}", local(ms).format("%Y%m%dT%H%M%S")));
    partes.join(";")
}

fn lista_ms(s: &str) -> Vec<i64> {
    s.split(',').filter_map(|x| x.trim().parse().ok()).collect()
}

/// Inícios das ocorrências que cruzam [de, ate).
pub fn expandir(inicio: i64, fim: i64, regra: Option<&str>, excecoes: &[i64], de: i64, ate: i64) -> Vec<i64> {
    let dur = (fim - inicio).max(0);
    let Some(regra) = regra else {
        return if inicio < ate && inicio + dur.max(1) > de { vec![inicio] } else { vec![] };
    };
    if inicio >= ate {
        return vec![];
    }
    let Ok(conj) = regra.parse::<RRule<Unvalidated>>().and_then(|r| r.build(em_tz(inicio)).map_err(Into::into)) else {
        return vec![inicio].into_iter().filter(|s| *s < ate && s + dur.max(1) > de).collect();
    };
    let conj = conj.after(em_tz(de - dur - 1)).before(em_tz(ate));
    conj.all(5000)
        .dates
        .into_iter()
        .map(|d| d.timestamp_millis())
        .filter(|s| *s < ate && s + dur.max(1) > de && !excecoes.contains(s))
        .collect()
}

// ---------- agendas ----------

pub fn agendas(c: &Connection) -> R<Vec<Agenda>> {
    let mut q = c.prepare("SELECT id, nome, cor, visivel, url, atualizada_em, erro FROM agendas ORDER BY ordem, id")?;
    let linhas = q.query_map([], |r| {
        Ok(Agenda { id: r.get(0)?, nome: r.get(1)?, cor: r.get(2)?, visivel: r.get(3)?, url: r.get(4)?, atualizada_em: r.get(5)?, erro: r.get(6)? })
    })?;
    linhas.collect()
}

pub fn criar_agenda(c: &Connection, nome: &str, cor: &str, url: Option<&str>) -> R<i64> {
    c.execute(
        "INSERT INTO agendas (nome, cor, url, ordem) VALUES (?1, ?2, ?3, (SELECT coalesce(max(ordem), 0) + 1 FROM agendas))",
        params![nome.trim(), cor, url],
    )?;
    Ok(c.last_insert_rowid())
}

pub fn atualizar_agenda(c: &Connection, id: i64, nome: &str, cor: &str, visivel: bool) -> R<()> {
    c.execute("UPDATE agendas SET nome = ?2, cor = ?3, visivel = ?4 WHERE id = ?1", params![id, nome.trim(), cor, visivel])?;
    Ok(())
}

pub fn apagar_agenda(c: &Connection, id: i64) -> R<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute("DELETE FROM busca WHERE app = ?1 AND item_id IN (SELECT id FROM eventos WHERE agenda_id = ?2)", params![APP, id])?;
    tx.execute("DELETE FROM agendas WHERE id = ?1", [id])?;
    tx.commit()
}

fn somente_leitura(c: &Connection, agenda_id: i64) -> R<bool> {
    c.query_row("SELECT url IS NOT NULL FROM agendas WHERE id = ?1", [agenda_id], |r| r.get(0))
}

// ---------- eventos ----------

const CAMPOS: &str = "id, agenda_id, titulo, local, notas, inicio, fim, dia_inteiro, regra, lembrete_min, pai_id, ocorrencia, excecoes";

fn evento_da_linha(r: &rusqlite::Row) -> R<(Evento, Vec<i64>)> {
    let excecoes: String = r.get(12)?;
    Ok((
        Evento {
            id: r.get(0)?,
            agenda_id: r.get(1)?,
            titulo: r.get(2)?,
            local: r.get(3)?,
            notas: r.get(4)?,
            inicio: r.get(5)?,
            fim: r.get(6)?,
            dia_inteiro: r.get(7)?,
            regra: r.get(8)?,
            lembrete_min: r.get(9)?,
            pai_id: r.get(10)?,
            ocorrencia: r.get(11)?,
        },
        lista_ms(&excecoes),
    ))
}

pub fn ler(c: &Connection, id: i64) -> R<Option<Evento>> {
    c.query_row(&format!("SELECT {CAMPOS} FROM eventos WHERE id = ?1"), [id], evento_da_linha).optional().map(|o| o.map(|(e, _)| e))
}

/// Ocorrências das agendas visíveis que cruzam [de, ate), em ordem de início.
pub fn ocorrencias(c: &Connection, de: i64, ate: i64) -> R<Vec<Ocorrencia>> {
    let mut q = c.prepare(&format!(
        "SELECT {CAMPOS}, a.cor, a.url IS NOT NULL FROM eventos e JOIN agendas a ON a.id = e.agenda_id
         WHERE a.visivel = 1 AND e.inicio < ?2 AND (e.regra IS NOT NULL OR e.fim > ?1)"
    ).replace("SELECT id,", "SELECT e.id,"))?;
    let linhas: Vec<(Evento, Vec<i64>, String, bool)> = q
        .query_map(params![de, ate], |r| {
            let (e, x) = evento_da_linha(r)?;
            Ok((e, x, r.get(13)?, r.get(14)?))
        })?
        .collect::<R<_>>()?;
    let trocadas: HashSet<(i64, i64)> = c
        .prepare("SELECT pai_id, ocorrencia FROM eventos WHERE pai_id IS NOT NULL")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<R<_>>()?;
    let mut saida = vec![];
    for (e, excecoes, cor, leitura) in linhas {
        let dur = e.fim - e.inicio;
        for s in expandir(e.inicio, e.fim, e.regra.as_deref(), &excecoes, de, ate) {
            if e.regra.is_some() && trocadas.contains(&(e.id, s)) {
                continue;
            }
            saida.push(Ocorrencia {
                evento_id: e.id,
                agenda_id: e.agenda_id,
                cor: cor.clone(),
                titulo: e.titulo.clone(),
                local: e.local.clone(),
                inicio: s,
                fim: s + dur,
                dia_inteiro: e.dia_inteiro,
                repete: e.regra.is_some() || e.pai_id.is_some(),
                somente_leitura: leitura,
                ocorrencia: e.ocorrencia.unwrap_or(s),
            });
        }
    }
    saida.sort_by_key(|o| (o.inicio, !o.dia_inteiro, o.evento_id));
    Ok(saida)
}

fn indexar(c: &Connection, id: i64) -> R<()> {
    c.execute("DELETE FROM busca WHERE app = ?1 AND item_id = ?2", params![APP, id])?;
    c.execute(
        "INSERT INTO busca (app, item_id, titulo, texto) SELECT ?1, id, titulo, local || ' ' || notas FROM eventos WHERE id = ?2",
        params![APP, id],
    )?;
    Ok(())
}

fn novo_uid(agora: i64) -> String {
    let n = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.subsec_nanos()).unwrap_or(0);
    format!("{agora}-{n:09}@open-office")
}

fn inserir(c: &Connection, e: &Evento, uid: &str, agora: i64) -> R<i64> {
    c.execute(
        "INSERT INTO eventos (agenda_id, uid, titulo, local, notas, inicio, fim, dia_inteiro, regra, lembrete_min, pai_id, ocorrencia, criado_em, alterado_em)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13)",
        params![e.agenda_id, uid, e.titulo.trim(), e.local, e.notas, e.inicio, e.fim, e.dia_inteiro, e.regra, e.lembrete_min, e.pai_id, e.ocorrencia, agora],
    )?;
    let id = c.last_insert_rowid();
    indexar(c, id)?;
    Ok(id)
}

fn atualizar(c: &Connection, id: i64, e: &Evento, agora: i64) -> R<()> {
    c.execute(
        "UPDATE eventos SET agenda_id = ?2, titulo = ?3, local = ?4, notas = ?5, inicio = ?6, fim = ?7, dia_inteiro = ?8,
           regra = ?9, lembrete_min = ?10, alterado_em = ?11 WHERE id = ?1",
        params![id, e.agenda_id, e.titulo.trim(), e.local, e.notas, e.inicio, e.fim, e.dia_inteiro, e.regra, e.lembrete_min, agora],
    )?;
    c.execute("DELETE FROM eventos_avisos WHERE evento_id = ?1 AND estado <> 2", [id])?;
    indexar(c, id)
}

/// Cria ou muda um evento. Em evento que repete, `ocorrencia` diz qual vez foi mexida e `alcance` até onde vale.
pub fn salvar(c: &Connection, e: &Evento, alcance: Alcance, ocorrencia: Option<i64>, agora: i64) -> Result<i64, String> {
    let err = |e: rusqlite::Error| e.to_string();
    if e.titulo.trim().is_empty() {
        return Err("o evento precisa de um título".into());
    }
    if e.fim < e.inicio {
        return Err("o fim vem antes do início".into());
    }
    if let Some(r) = &e.regra {
        if !regra_valida(r, e.inicio) {
            return Err("repetição inválida".into());
        }
    }
    if somente_leitura(c, e.agenda_id).map_err(err)? {
        return Err("essa agenda vem de um link e é só para ler".into());
    }
    let tx = c.unchecked_transaction().map_err(err)?;
    let id = if e.id == 0 {
        let mut novo = e.clone();
        novo.pai_id = None;
        novo.ocorrencia = None;
        inserir(&tx, &novo, &novo_uid(agora), agora).map_err(err)?
    } else {
        let atual = ler(&tx, e.id).map_err(err)?.ok_or("esse evento não existe mais")?;
        let o = ocorrencia.unwrap_or(atual.inicio);
        match (atual.regra.is_some(), alcance) {
            (false, _) => {
                atualizar(&tx, e.id, e, agora).map_err(err)?;
                e.id
            }
            (true, Alcance::Este) => {
                let uid: String = tx.query_row("SELECT uid FROM eventos WHERE id = ?1", [e.id], |r| r.get(0)).map_err(err)?;
                let filho = Evento { regra: None, pai_id: Some(e.id), ocorrencia: Some(o), ..e.clone() };
                inserir(&tx, &filho, &uid, agora).map_err(err)?
            }
            (true, Alcance::Seguintes) if o > atual.inicio => {
                let antiga = com_fim(atual.regra.as_deref().unwrap_or(""), o - 1000);
                tx.execute("UPDATE eventos SET regra = ?2 WHERE id = ?1", params![e.id, antiga]).map_err(err)?;
                tx.execute("DELETE FROM eventos WHERE pai_id = ?1 AND ocorrencia >= ?2", params![e.id, o]).map_err(err)?;
                inserir(&tx, &Evento { pai_id: None, ocorrencia: None, ..e.clone() }, &novo_uid(agora), agora).map_err(err)?
            }
            (true, _) => {
                // Todos: a mudança de horário feita nesta vez vale para a regra inteira.
                let desloca = e.inicio - o;
                let dur = e.fim - e.inicio;
                let inicio = atual.inicio + desloca;
                atualizar(&tx, e.id, &Evento { inicio, fim: inicio + dur, ..e.clone() }, agora).map_err(err)?;
                e.id
            }
        }
    };
    tx.commit().map_err(err)?;
    Ok(id)
}

/// Apaga um evento. Em evento que repete, `alcance` diz se é só esta vez, desta em diante ou todas.
pub fn apagar(c: &Connection, id: i64, alcance: Alcance, ocorrencia: Option<i64>) -> Result<(), String> {
    let err = |e: rusqlite::Error| e.to_string();
    let e = ler(c, id).map_err(err)?.ok_or("esse evento não existe mais")?;
    if somente_leitura(c, e.agenda_id).map_err(err)? {
        return Err("essa agenda vem de um link e é só para ler".into());
    }
    let tx = c.unchecked_transaction().map_err(err)?;
    let excecao = |tx: &Connection, pai: i64, o: i64| -> R<()> {
        tx.execute(
            "UPDATE eventos SET excecoes = CASE WHEN excecoes = '' THEN ?2 ELSE excecoes || ',' || ?2 END WHERE id = ?1",
            params![pai, o.to_string()],
        )?;
        Ok(())
    };
    let apagar_tudo = |tx: &Connection, id: i64| -> R<()> {
        tx.execute("DELETE FROM busca WHERE app = ?1 AND item_id IN (SELECT id FROM eventos WHERE id = ?2 OR pai_id = ?2)", params![APP, id])?;
        tx.execute("DELETE FROM eventos WHERE id = ?1", [id])?;
        Ok(())
    };
    match (e.pai_id, e.regra.is_some(), alcance) {
        (Some(pai), _, Alcance::Este) => {
            excecao(&tx, pai, e.ocorrencia.unwrap_or(e.inicio)).map_err(err)?;
            apagar_tudo(&tx, id).map_err(err)?;
        }
        (Some(pai), _, _) => {
            tx.commit().map_err(err)?;
            return apagar(c, pai, alcance, e.ocorrencia);
        }
        (None, true, Alcance::Este) => {
            let o = ocorrencia.unwrap_or(e.inicio);
            excecao(&tx, id, o).map_err(err)?;
            tx.execute("DELETE FROM eventos WHERE pai_id = ?1 AND ocorrencia = ?2", params![id, o]).map_err(err)?;
        }
        (None, true, Alcance::Seguintes) if ocorrencia.is_some_and(|o| o > e.inicio) => {
            let o = ocorrencia.unwrap_or(e.inicio);
            tx.execute("UPDATE eventos SET regra = ?2 WHERE id = ?1", params![id, com_fim(e.regra.as_deref().unwrap_or(""), o - 1000)]).map_err(err)?;
            tx.execute("DELETE FROM eventos WHERE pai_id = ?1 AND ocorrencia >= ?2", params![id, o]).map_err(err)?;
        }
        _ => apagar_tudo(&tx, id).map_err(err)?,
    }
    tx.commit().map_err(err)
}

// ---------- tarefas no calendário ----------

pub fn tarefas_no_periodo(c: &Connection, de: i64, ate: i64) -> R<Vec<TarefaNoDia>> {
    let mut q = c.prepare(
        "SELECT t.id, t.titulo, t.prazo, t.prazo_com_hora, l.nome FROM tarefas t JOIN listas l ON l.id = t.lista_id
         WHERE t.feita = 0 AND t.pai_id IS NULL AND t.prazo >= ?1 AND t.prazo < ?2 ORDER BY t.prazo, t.prioridade DESC",
    )?;
    let linhas = q.query_map(params![de, ate], |r| {
        Ok(TarefaNoDia { id: r.get(0)?, titulo: r.get(1)?, prazo: r.get(2)?, com_hora: r.get(3)?, lista: r.get(4)? })
    })?;
    linhas.collect()
}

// ---------- lembretes ----------

/// Lembretes que chegaram na hora (cada ocorrência uma vez). Passam a ficar "na tela".
pub fn avisos_chegando(c: &Connection, agora: i64) -> R<Vec<Aviso>> {
    let todas = ocorrencias_com_lembrete(c, agora - DIA, agora + 2 * DIA)?;
    let mut estado: HashMap<(i64, i64), (i64, Option<i64>)> = HashMap::new();
    for (k1, k2, s, a) in c
        .prepare("SELECT evento_id, ocorrencia, estado, ate FROM eventos_avisos")?
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?, r.get::<_, i64>(2)?, r.get::<_, Option<i64>>(3)?)))?
        .collect::<R<Vec<_>>>()?
    {
        estado.insert((k1, k2), (s, a));
    }
    let mut chegando = vec![];
    for (o, lembrete, agenda) in todas {
        let hora = o.inicio - lembrete * MIN;
        let pronto = match estado.get(&(o.evento_id, o.ocorrencia)) {
            None => hora <= agora && o.fim.max(o.inicio + MIN) > agora,
            Some((3, Some(ate))) => *ate <= agora,
            Some(_) => false,
        };
        if pronto {
            c.execute(
                "INSERT INTO eventos_avisos (evento_id, ocorrencia, estado) VALUES (?1, ?2, 1)
                 ON CONFLICT(evento_id, ocorrencia) DO UPDATE SET estado = 1, ate = NULL",
                params![o.evento_id, o.ocorrencia],
            )?;
            chegando.push(Aviso { evento_id: o.evento_id, ocorrencia: o.ocorrencia, titulo: o.titulo, inicio: o.inicio, dia_inteiro: o.dia_inteiro, agenda, cor: o.cor });
        }
    }
    Ok(chegando)
}

fn ocorrencias_com_lembrete(c: &Connection, de: i64, ate: i64) -> R<Vec<(Ocorrencia, i64, String)>> {
    let lembretes: HashMap<i64, (i64, String)> = c
        .prepare("SELECT e.id, e.lembrete_min, a.nome FROM eventos e JOIN agendas a ON a.id = e.agenda_id WHERE e.lembrete_min IS NOT NULL")?
        .query_map([], |r| Ok((r.get(0)?, (r.get(1)?, r.get(2)?))))?
        .collect::<R<_>>()?;
    Ok(ocorrencias(c, de, ate)?
        .into_iter()
        .filter_map(|o| lembretes.get(&o.evento_id).map(|(m, a)| (o, *m, a.clone())))
        .collect())
}

/// Avisos na tela (esperando Adiar, Abrir ou Dispensar).
pub fn avisos_na_tela(c: &Connection, agora: i64) -> R<Vec<Aviso>> {
    let na_tela: HashSet<(i64, i64)> = c
        .prepare("SELECT evento_id, ocorrencia FROM eventos_avisos WHERE estado = 1")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<R<_>>()?;
    if na_tela.is_empty() {
        return Ok(vec![]);
    }
    Ok(ocorrencias_com_lembrete(c, agora - 2 * DIA, agora + 2 * DIA)?
        .into_iter()
        .filter(|(o, _, _)| na_tela.contains(&(o.evento_id, o.ocorrencia)))
        .map(|(o, _, agenda)| Aviso { evento_id: o.evento_id, ocorrencia: o.ocorrencia, titulo: o.titulo, inicio: o.inicio, dia_inteiro: o.dia_inteiro, agenda, cor: o.cor })
        .collect())
}

pub fn adiar_aviso(c: &Connection, evento_id: i64, ocorrencia: i64, agora: i64) -> R<()> {
    c.execute("UPDATE eventos_avisos SET estado = 3, ate = ?3 WHERE evento_id = ?1 AND ocorrencia = ?2", params![evento_id, ocorrencia, agora + ADIAR])?;
    Ok(())
}

pub fn dispensar_aviso(c: &Connection, evento_id: i64, ocorrencia: i64) -> R<()> {
    c.execute(
        "INSERT INTO eventos_avisos (evento_id, ocorrencia, estado) VALUES (?1, ?2, 2)
         ON CONFLICT(evento_id, ocorrencia) DO UPDATE SET estado = 2, ate = NULL",
        params![evento_id, ocorrencia],
    )?;
    Ok(())
}
// ---------- .ics ----------

fn escapar(s: &str) -> String {
    s.replace('\\', "\\\\").replace(';', "\\;").replace(',', "\\,").replace("\r\n", "\\n").replace('\n', "\\n")
}

fn desescapar(s: &str) -> String {
    let mut saida = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(ch) = it.next() {
        if ch == '\\' {
            match it.next() {
                Some('n') | Some('N') => saida.push('\n'),
                Some(o) => saida.push(o),
                None => {}
            }
        } else {
            saida.push(ch);
        }
    }
    saida
}

/// Quebra a linha em pedaços de até 75 bytes (regra do iCalendar), sem cortar um caractere.
fn dobrar(linha: &str) -> String {
    let mut saida = String::new();
    let mut tam = 0;
    for ch in linha.chars() {
        let n = ch.len_utf8();
        if tam + n > 75 {
            saida.push_str("\r\n ");
            tam = 1;
        }
        saida.push(ch);
        tam += n;
    }
    saida + "\r\n"
}

fn data_ics(ms: i64, dia_inteiro: bool) -> String {
    if dia_inteiro {
        local(ms).format("%Y%m%d").to_string()
    } else {
        Utc.timestamp_millis_opt(ms).single().unwrap_or_default().format("%Y%m%dT%H%M%SZ").to_string()
    }
}

fn prop_data(nome: &str, ms: i64, dia_inteiro: bool) -> String {
    if dia_inteiro {
        format!("{nome};VALUE=DATE:{}", data_ics(ms, true))
    } else {
        format!("{nome}:{}", data_ics(ms, false))
    }
}

/// UNTIL guardado em hora local vira UTC (ou DATE) no arquivo, como pede o iCalendar.
fn regra_para_ics(regra: &str, dia_inteiro: bool) -> String {
    regra
        .split(';')
        .map(|p| match p.strip_prefix("UNTIL=").and_then(|v| NaiveDateTime::parse_from_str(v, "%Y%m%dT%H%M%S").ok()) {
            Some(n) => {
                let ms = Local.from_local_datetime(&n).earliest().map(|d| d.timestamp_millis()).unwrap_or(0);
                format!("UNTIL={}", data_ics(ms, dia_inteiro))
            }
            None => p.to_string(),
        })
        .collect::<Vec<_>>()
        .join(";")
}

pub fn exportar_agenda(c: &Connection, agenda_id: i64, agora: i64) -> Result<String, String> {
    let err = |e: rusqlite::Error| e.to_string();
    let nome: String = c.query_row("SELECT nome FROM agendas WHERE id = ?1", [agenda_id], |r| r.get(0)).map_err(err)?;
    let mut q = c.prepare(&format!("SELECT {CAMPOS}, uid FROM eventos WHERE agenda_id = ?1 ORDER BY pai_id IS NOT NULL, inicio")).map_err(err)?;
    let eventos: Vec<(Evento, Vec<i64>, String)> = q
        .query_map([agenda_id], |r| {
            let (e, x) = evento_da_linha(r)?;
            Ok((e, x, r.get(13)?))
        })
        .map_err(err)?
        .collect::<R<_>>()
        .map_err(err)?;
    let mut ics = String::new();
    for l in ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Open World//Open Office//PT-BR", "CALSCALE:GREGORIAN"] {
        ics.push_str(&dobrar(l));
    }
    ics.push_str(&dobrar(&format!("X-WR-CALNAME:{}", escapar(&nome))));
    for (e, excecoes, uid) in eventos {
        ics += "BEGIN:VEVENT\r\n";
        ics.push_str(&dobrar(&format!("UID:{uid}")));
        ics.push_str(&dobrar(&format!("DTSTAMP:{}", data_ics(agora, false))));
        if let Some(o) = e.ocorrencia {
            ics.push_str(&dobrar(&prop_data("RECURRENCE-ID", o, e.dia_inteiro)));
        }
        ics.push_str(&dobrar(&prop_data("DTSTART", e.inicio, e.dia_inteiro)));
        ics.push_str(&dobrar(&prop_data("DTEND", e.fim, e.dia_inteiro)));
        ics.push_str(&dobrar(&format!("SUMMARY:{}", escapar(&e.titulo))));
        if !e.local.is_empty() {
            ics.push_str(&dobrar(&format!("LOCATION:{}", escapar(&e.local))));
        }
        if !e.notas.is_empty() {
            ics.push_str(&dobrar(&format!("DESCRIPTION:{}", escapar(&e.notas))));
        }
        if let Some(r) = &e.regra {
            ics.push_str(&dobrar(&format!("RRULE:{}", regra_para_ics(r, e.dia_inteiro))));
        }
        for x in excecoes {
            ics.push_str(&dobrar(&prop_data("EXDATE", x, e.dia_inteiro)));
        }
        if let Some(m) = e.lembrete_min {
            ics += "BEGIN:VALARM\r\nACTION:DISPLAY\r\n";
            ics.push_str(&dobrar(&format!("DESCRIPTION:{}", escapar(&e.titulo))));
            ics.push_str(&dobrar(&format!("TRIGGER:-PT{m}M")));
            ics += "END:VALARM\r\n";
        }
        ics += "END:VEVENT\r\n";
    }
    ics += "END:VCALENDAR\r\n";
    Ok(ics)
}

struct Prop {
    nome: String,
    params: HashMap<String, String>,
    valor: String,
}

fn linhas_ics(texto: &str) -> Vec<Prop> {
    let mut juntas: Vec<String> = vec![];
    for l in texto.lines() {
        if (l.starts_with(' ') || l.starts_with('\t')) && !juntas.is_empty() {
            juntas.last_mut().unwrap().push_str(&l[1..]);
        } else if !l.trim().is_empty() {
            juntas.push(l.to_string());
        }
    }
    juntas
        .into_iter()
        .filter_map(|l| {
            let mut aspas = false;
            let dois = l.char_indices().find(|(_, c)| {
                if *c == '"' {
                    aspas = !aspas;
                }
                *c == ':' && !aspas
            })?.0;
            let (cab, valor) = (&l[..dois], &l[dois + 1..]);
            let mut partes = cab.split(';');
            let nome = partes.next()?.to_ascii_uppercase();
            let params = partes
                .filter_map(|p| p.split_once('=').map(|(k, v)| (k.to_ascii_uppercase(), v.trim_matches('"').to_string())))
                .collect();
            Some(Prop { nome, params, valor: valor.to_string() })
        })
        .collect()
}

/// Data de um DTSTART/DTEND/EXDATE/RECURRENCE-ID: (ms, é só a data).
fn ler_data(valor: &str, params: &HashMap<String, String>) -> Option<(i64, bool)> {
    let v = valor.trim();
    if params.get("VALUE").is_some_and(|x| x.eq_ignore_ascii_case("DATE")) || (v.len() == 8 && v.chars().all(|c| c.is_ascii_digit())) {
        let d = NaiveDate::parse_from_str(&v[..8.min(v.len())], "%Y%m%d").ok()?;
        return Some((Local.from_local_datetime(&d.and_hms_opt(0, 0, 0)?).earliest()?.timestamp_millis(), true));
    }
    let (texto, utc) = match v.strip_suffix('Z') {
        Some(t) => (t, true),
        None => (v, false),
    };
    let n = NaiveDateTime::parse_from_str(texto, "%Y%m%dT%H%M%S").ok()?;
    let ms = if utc {
        Utc.from_utc_datetime(&n).timestamp_millis()
    } else if let Some(tz) = params.get("TZID").and_then(|t| t.parse::<chrono_tz::Tz>().ok()) {
        tz.from_local_datetime(&n).earliest()?.timestamp_millis()
    } else {
        Local.from_local_datetime(&n).earliest()?.timestamp_millis()
    };
    Some((ms, false))
}

/// DURATION do iCalendar (P1DT2H30M, PT45M, P2W) em ms.
fn ler_duracao(v: &str) -> Option<i64> {
    let (sinal, v) = match v.strip_prefix('-') {
        Some(r) => (-1, r),
        None => (1, v.trim_start_matches('+')),
    };
    let v = v.strip_prefix('P')?;
    let (mut total, mut num, mut hora) = (0i64, String::new(), false);
    for ch in v.chars() {
        match ch {
            '0'..='9' => num.push(ch),
            'T' => hora = true,
            u => {
                let n: i64 = num.parse().ok()?;
                num.clear();
                total += n * match (u, hora) {
                    ('W', _) => 7 * DIA,
                    ('D', _) => DIA,
                    ('H', true) => 60 * MIN,
                    ('M', true) => MIN,
                    ('S', true) => 1000,
                    _ => return None,
                };
            }
        }
    }
    Some(sinal * total)
}

/// RRULE do arquivo vira a forma guardada: UNTIL em hora local, sem Z.
fn regra_do_ics(regra: &str, dia_inteiro: bool) -> String {
    regra
        .split(';')
        .map(|p| match p.strip_prefix("UNTIL=") {
            Some(v) => match ler_data(v, &HashMap::new()) {
                Some((ms, true)) => format!("UNTIL={}", local(ms).format("%Y%m%dT235959")),
                Some((ms, false)) => format!("UNTIL={}", local(ms).format("%Y%m%dT%H%M%S")),
                None => p.to_string(),
            },
            None => p.to_string(),
        })
        .filter(|p| !(dia_inteiro && p.is_empty()))
        .collect::<Vec<_>>()
        .join(";")
}

pub fn nome_do_ics(texto: &str) -> Option<String> {
    linhas_ics(texto).into_iter().find(|p| p.nome == "X-WR-CALNAME").map(|p| desescapar(&p.valor)).filter(|n| !n.trim().is_empty())
}

/// Lê os eventos de um .ics para dentro da agenda. Devolve quantos entraram.
pub fn importar_ics(c: &Connection, texto: &str, agenda_id: i64, agora: i64) -> Result<usize, String> {
    let tx = c.unchecked_transaction().map_err(|e| e.to_string())?;
    let n = ler_ics_para(&tx, texto, agenda_id, agora)?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(n)
}

/// Igual a `importar_ics`, mas dentro da transação de quem chamou.
fn ler_ics_para(tx: &Connection, texto: &str, agenda_id: i64, agora: i64) -> Result<usize, String> {
    let err = |e: rusqlite::Error| e.to_string();
    let props = linhas_ics(texto);
    if !props.iter().any(|p| p.nome == "BEGIN" && p.valor.eq_ignore_ascii_case("VCALENDAR")) {
        return Err("esse arquivo não é um calendário (.ics)".into());
    }
    struct Lido {
        uid: String,
        e: Evento,
        excecoes: Vec<i64>,
        rec_id: Option<i64>,
        cancelado: bool,
    }
    let mut lidos: Vec<Lido> = vec![];
    let mut atual: Option<(Lido, Option<i64>)> = None;
    let mut em_alarme = false;
    for p in props {
        match (p.nome.as_str(), p.valor.to_ascii_uppercase().as_str()) {
            ("BEGIN", "VEVENT") => {
                atual = Some((Lido { uid: String::new(), e: Evento { agenda_id, ..Default::default() }, excecoes: vec![], rec_id: None, cancelado: false }, None))
            }
            ("BEGIN", "VALARM") => em_alarme = true,
            ("END", "VALARM") => em_alarme = false,
            ("END", "VEVENT") => {
                if let Some((mut l, dur)) = atual.take() {
                    if l.e.fim == 0 {
                        l.e.fim = l.e.inicio + dur.unwrap_or(if l.e.dia_inteiro { DIA } else { 0 });
                    }
                    if l.e.inicio != 0 && !l.cancelado {
                        lidos.push(l);
                    }
                }
            }
            _ => {
                let Some((l, dur)) = atual.as_mut() else { continue };
                if em_alarme {
                    if p.nome == "TRIGGER" {
                        if let Some(d) = ler_duracao(&p.valor) {
                            l.e.lembrete_min = Some((-d / MIN).max(0));
                        }
                    }
                    continue;
                }
                match p.nome.as_str() {
                    "UID" => l.uid = p.valor.clone(),
                    "SUMMARY" => l.e.titulo = desescapar(&p.valor),
                    "LOCATION" => l.e.local = desescapar(&p.valor),
                    "DESCRIPTION" => l.e.notas = desescapar(&p.valor),
                    "STATUS" => l.cancelado = p.valor.eq_ignore_ascii_case("CANCELLED"),
                    "DTSTART" => {
                        if let Some((ms, data)) = ler_data(&p.valor, &p.params) {
                            l.e.inicio = ms;
                            l.e.dia_inteiro = data;
                        }
                    }
                    "DTEND" => {
                        if let Some((ms, _)) = ler_data(&p.valor, &p.params) {
                            l.e.fim = ms;
                        }
                    }
                    "DURATION" => *dur = ler_duracao(&p.valor),
                    "RRULE" => l.e.regra = Some(p.valor.clone()),
                    "EXDATE" => l.excecoes.extend(p.valor.split(',').filter_map(|v| ler_data(v, &p.params).map(|x| x.0))),
                    "RECURRENCE-ID" => l.rec_id = ler_data(&p.valor, &p.params).map(|x| x.0),
                    _ => {}
                }
            }
        }
    }
    let mut por_uid: HashMap<String, i64> = HashMap::new();
    let mut total = 0;
    lidos.sort_by_key(|l| l.rec_id.is_some());
    for mut l in lidos {
        if l.e.titulo.trim().is_empty() {
            l.e.titulo = "(sem título)".into();
        }
        l.e.fim = l.e.fim.max(l.e.inicio);
        if let Some(r) = l.e.regra.take() {
            let r = regra_do_ics(&r, l.e.dia_inteiro);
            l.e.regra = regra_valida(&r, l.e.inicio).then_some(r);
        }
        let uid = if l.uid.is_empty() { novo_uid(agora + total as i64) } else { l.uid.clone() };
        if let Some(o) = l.rec_id {
            let Some(pai) = por_uid.get(&uid).copied() else { continue };
            l.e.pai_id = Some(pai);
            l.e.ocorrencia = Some(o);
            l.e.regra = None;
        }
        let id = inserir(&tx, &l.e, &uid, agora).map_err(err)?;
        if !l.excecoes.is_empty() {
            let x = l.excecoes.iter().map(i64::to_string).collect::<Vec<_>>().join(",");
            tx.execute("UPDATE eventos SET excecoes = ?2 WHERE id = ?1", params![id, x]).map_err(err)?;
        }
        if l.rec_id.is_none() {
            por_uid.insert(uid, id);
        }
        total += 1;
    }
    Ok(total)
}

// ---------- assinaturas ----------

/// Baixa o .ics de uma assinatura (webcal vira https). Até 10 MB, 20 segundos.
pub fn baixar(url: &str) -> Result<String, String> {
    use std::io::Read;
    let url = url.trim();
    let url = match url.strip_prefix("webcal://") {
        Some(r) => format!("https://{r}"),
        None => url.to_string(),
    };
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("o link precisa começar com https://, http:// ou webcal://".into());
    }
    let agente = ureq::AgentBuilder::new().timeout(std::time::Duration::from_secs(20)).build();
    let resp = agente.get(&url).set("User-Agent", "OpenOffice-Calendar").call().map_err(|e| match e {
        ureq::Error::Status(c, _) => format!("o servidor respondeu {c}"),
        _ => "não consegui baixar (sem internet ou link fora do ar)".to_string(),
    })?;
    let mut bytes = vec![];
    resp.into_reader().take(10 * 1024 * 1024 + 1).read_to_end(&mut bytes).map_err(|_| "a conexão caiu no meio".to_string())?;
    if bytes.len() > 10 * 1024 * 1024 {
        return Err("o calendário passa de 10 MB".into());
    }
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

/// Troca os eventos da assinatura pelos do arquivo baixado.
pub fn atualizar_assinatura(c: &Connection, agenda_id: i64, resultado: Result<String, String>, agora: i64) -> Result<usize, String> {
    let err = |e: rusqlite::Error| e.to_string();
    let texto = match resultado {
        Ok(t) => t,
        Err(e) => {
            c.execute("UPDATE agendas SET erro = ?2, atualizada_em = ?3 WHERE id = ?1", params![agenda_id, e, agora]).map_err(err)?;
            return Err(e);
        }
    };
    let tx = c.unchecked_transaction().map_err(err)?;
    tx.execute("DELETE FROM busca WHERE app = ?1 AND item_id IN (SELECT id FROM eventos WHERE agenda_id = ?2)", params![APP, agenda_id]).map_err(err)?;
    tx.execute("DELETE FROM eventos WHERE agenda_id = ?1", [agenda_id]).map_err(err)?;
    match ler_ics_para(&tx, &texto, agenda_id, agora) {
        Ok(n) => {
            tx.execute("UPDATE agendas SET erro = NULL, atualizada_em = ?2 WHERE id = ?1", params![agenda_id, agora]).map_err(err)?;
            tx.commit().map_err(err)?;
            Ok(n)
        }
        Err(e) => {
            drop(tx);
            c.execute("UPDATE agendas SET erro = ?2, atualizada_em = ?3 WHERE id = ?1", params![agenda_id, e, agora]).map_err(err)?;
            Err(e)
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }
    fn em(a: i32, m: u32, d: u32, h: u32, mi: u32) -> i64 {
        Local.with_ymd_and_hms(a, m, d, h, mi, 0).earliest().unwrap().timestamp_millis()
    }
    fn ev(titulo: &str, inicio: i64, fim: i64, regra: Option<&str>) -> Evento {
        Evento { agenda_id: 1, titulo: titulo.into(), inicio, fim, regra: regra.map(String::from), ..Default::default() }
    }
    fn dias(v: &[Ocorrencia]) -> Vec<String> {
        v.iter().map(|o| format!("{} {}", local(o.inicio).format("%d/%m %H:%M"), o.titulo)).collect()
    }

    #[test]
    fn vem_com_a_agenda_pessoal() {
        let c = novo();
        assert_eq!(agendas(&c).unwrap()[0].nome, "Pessoal");
    }

    #[test]
    fn evento_simples_aparece_no_periodo_que_cruza() {
        let c = novo();
        salvar(&c, &ev("Dentista", em(2026, 12, 16, 14, 0), em(2026, 12, 16, 15, 0), None), Alcance::Todos, None, 0).unwrap();
        assert_eq!(dias(&ocorrencias(&c, em(2026, 12, 16, 0, 0), em(2026, 12, 17, 0, 0)).unwrap()), ["16/12 14:00 Dentista"]);
        assert!(ocorrencias(&c, em(2026, 12, 16, 15, 0), em(2026, 12, 17, 0, 0)).unwrap().is_empty(), "fim é exclusivo");
    }

    #[test]
    fn repeticao_semanal_com_excecao_e_fim() {
        let c = novo();
        let id = salvar(&c, &ev("Aula", em(2026, 12, 1, 19, 0), em(2026, 12, 1, 20, 0), Some("FREQ=WEEKLY;BYDAY=TU,TH")), Alcance::Todos, None, 0).unwrap();
        apagar(&c, id, Alcance::Este, Some(em(2026, 12, 3, 19, 0))).unwrap();
        let v = ocorrencias(&c, em(2026, 12, 1, 0, 0), em(2026, 12, 11, 0, 0)).unwrap();
        assert_eq!(dias(&v), ["01/12 19:00 Aula", "08/12 19:00 Aula", "10/12 19:00 Aula"]);
        assert!(v.iter().all(|o| o.repete));
        apagar(&c, id, Alcance::Seguintes, Some(em(2026, 12, 10, 19, 0))).unwrap();
        assert_eq!(ocorrencias(&c, em(2026, 12, 1, 0, 0), em(2027, 1, 31, 0, 0)).unwrap().len(), 2);
    }

    #[test]
    fn mudar_so_esta_vez_cria_um_evento_proprio() {
        let c = novo();
        let id = salvar(&c, &ev("Reunião", em(2026, 12, 14, 10, 0), em(2026, 12, 14, 11, 0), Some("FREQ=DAILY;COUNT=3")), Alcance::Todos, None, 0).unwrap();
        let o = em(2026, 12, 15, 10, 0);
        let mut e = ler(&c, id).unwrap().unwrap();
        e.inicio = em(2026, 12, 15, 16, 0);
        e.fim = em(2026, 12, 15, 17, 0);
        e.titulo = "Reunião (mudou)".into();
        salvar(&c, &e, Alcance::Este, Some(o), 1).unwrap();
        let v = ocorrencias(&c, em(2026, 12, 14, 0, 0), em(2026, 12, 20, 0, 0)).unwrap();
        assert_eq!(dias(&v), ["14/12 10:00 Reunião", "15/12 16:00 Reunião (mudou)", "16/12 10:00 Reunião"]);
        assert_eq!(v[1].ocorrencia, o, "a vez alterada guarda qual ocorrência era");
        let filho = v[1].evento_id;
        apagar(&c, filho, Alcance::Este, None).unwrap();
        assert_eq!(ocorrencias(&c, em(2026, 12, 14, 0, 0), em(2026, 12, 20, 0, 0)).unwrap().len(), 2, "apagar a vez alterada não traz a original de volta");
    }

    #[test]
    fn mudar_desta_em_diante_divide_a_regra() {
        let c = novo();
        let id = salvar(&c, &ev("Treino", em(2026, 12, 14, 7, 0), em(2026, 12, 14, 8, 0), Some("FREQ=DAILY")), Alcance::Todos, None, 0).unwrap();
        let mut e = ler(&c, id).unwrap().unwrap();
        e.inicio = em(2026, 12, 16, 18, 0);
        e.fim = em(2026, 12, 16, 19, 0);
        salvar(&c, &e, Alcance::Seguintes, Some(em(2026, 12, 16, 7, 0)), 1).unwrap();
        let v = ocorrencias(&c, em(2026, 12, 14, 0, 0), em(2026, 12, 18, 0, 0)).unwrap();
        assert_eq!(dias(&v), ["14/12 07:00 Treino", "15/12 07:00 Treino", "16/12 18:00 Treino", "17/12 18:00 Treino"]);
    }

    #[test]
    fn mudar_todos_desloca_a_regra_inteira() {
        let c = novo();
        let id = salvar(&c, &ev("Café", em(2026, 12, 14, 9, 0), em(2026, 12, 14, 9, 30), Some("FREQ=DAILY;COUNT=2")), Alcance::Todos, None, 0).unwrap();
        let mut e = ler(&c, id).unwrap().unwrap();
        e.inicio = em(2026, 12, 15, 9, 15);
        e.fim = em(2026, 12, 15, 9, 45);
        salvar(&c, &e, Alcance::Todos, Some(em(2026, 12, 15, 9, 0)), 1).unwrap();
        let v = ocorrencias(&c, em(2026, 12, 14, 0, 0), em(2026, 12, 17, 0, 0)).unwrap();
        assert_eq!(dias(&v), ["14/12 09:15 Café", "15/12 09:15 Café"]);
    }

    #[test]
    fn dia_inteiro_e_mensal_mantem_a_meia_noite() {
        let c = novo();
        salvar(&c, &Evento { dia_inteiro: true, ..ev("Aluguel", em(2026, 1, 10, 0, 0), em(2026, 1, 11, 0, 0), Some("FREQ=MONTHLY")) }, Alcance::Todos, None, 0).unwrap();
        let v = ocorrencias(&c, em(2026, 3, 1, 0, 0), em(2026, 12, 31, 0, 0)).unwrap();
        assert_eq!(v.len(), 10);
        assert!(v.iter().all(|o| local(o.inicio).format("%d %H:%M").to_string() == "10 00:00" && o.fim - o.inicio == DIA || o.dia_inteiro));
    }

    #[test]
    fn agenda_escondida_e_assinatura_so_leitura() {
        let c = novo();
        salvar(&c, &ev("A", em(2026, 12, 16, 9, 0), em(2026, 12, 16, 10, 0), None), Alcance::Todos, None, 0).unwrap();
        atualizar_agenda(&c, 1, "Pessoal", "#e2445c", false).unwrap();
        assert!(ocorrencias(&c, em(2026, 12, 16, 0, 0), em(2026, 12, 17, 0, 0)).unwrap().is_empty());
        let feriados = criar_agenda(&c, "Feriados", "#2a9d8f", Some("https://exemplo/f.ics")).unwrap();
        let mut e = ev("Natal", em(2026, 12, 25, 0, 0), em(2026, 12, 26, 0, 0), None);
        e.agenda_id = feriados;
        assert!(salvar(&c, &e, Alcance::Todos, None, 0).unwrap_err().contains("só para ler"));
    }

    #[test]
    fn regra_invalida_e_titulo_vazio_sao_recusados() {
        let c = novo();
        assert!(salvar(&c, &ev("X", 0, 1, Some("FREQ=NUNCA")), Alcance::Todos, None, 0).is_err());
        assert!(salvar(&c, &ev("  ", 0, 1, None), Alcance::Todos, None, 0).is_err());
        assert!(salvar(&c, &ev("X", 10, 1, None), Alcance::Todos, None, 0).is_err());
    }

    #[test]
    fn lembrete_avisa_uma_vez_por_ocorrencia_adia_e_dispensa() {
        let c = novo();
        let mut e = ev("Remédio", em(2026, 12, 15, 8, 0), em(2026, 12, 15, 8, 15), Some("FREQ=DAILY"));
        e.lembrete_min = Some(10);
        let id = salvar(&c, &e, Alcance::Todos, None, 0).unwrap();
        assert!(avisos_chegando(&c, em(2026, 12, 15, 7, 49)).unwrap().is_empty());
        let a = avisos_chegando(&c, em(2026, 12, 15, 7, 50)).unwrap();
        assert_eq!((a.len(), a[0].evento_id, a[0].ocorrencia), (1, id, em(2026, 12, 15, 8, 0)));
        assert!(avisos_chegando(&c, em(2026, 12, 15, 7, 55)).unwrap().is_empty(), "não repete");
        assert_eq!(avisos_na_tela(&c, em(2026, 12, 15, 7, 55)).unwrap().len(), 1);
        adiar_aviso(&c, id, a[0].ocorrencia, em(2026, 12, 15, 7, 55)).unwrap();
        assert!(avisos_na_tela(&c, em(2026, 12, 15, 7, 56)).unwrap().is_empty());
        assert_eq!(avisos_chegando(&c, em(2026, 12, 15, 8, 5)).unwrap().len(), 1, "volta depois de 10 min");
        dispensar_aviso(&c, id, a[0].ocorrencia).unwrap();
        assert!(avisos_chegando(&c, em(2026, 12, 15, 8, 10)).unwrap().is_empty());
        assert_eq!(avisos_chegando(&c, em(2026, 12, 16, 7, 50)).unwrap().len(), 1, "o dia seguinte avisa de novo");
    }

    #[test]
    fn lembrete_de_evento_que_ja_acabou_nao_aparece() {
        let c = novo();
        let mut e = ev("Antigo", em(2026, 12, 15, 8, 0), em(2026, 12, 15, 9, 0), None);
        e.lembrete_min = Some(0);
        salvar(&c, &e, Alcance::Todos, None, 0).unwrap();
        assert!(avisos_chegando(&c, em(2026, 12, 15, 9, 30)).unwrap().is_empty());
    }

    #[test]
    fn tarefas_com_prazo_entram_no_periodo() {
        let c = novo();
        let l = crate::tasks::criar_lista(&c, "Casa").unwrap();
        crate::tasks::criar(&c, l, None, "Pagar luz", Some(em(2026, 12, 16, 0, 0)), 0).unwrap();
        let feita = crate::tasks::criar(&c, l, None, "Feita", Some(em(2026, 12, 16, 0, 0)), 0).unwrap();
        crate::tasks::concluir(&c, feita, true, 1).unwrap();
        crate::tasks::criar(&c, l, None, "Sem prazo", None, 0).unwrap();
        let t = tarefas_no_periodo(&c, em(2026, 12, 14, 0, 0), em(2026, 12, 21, 0, 0)).unwrap();
        assert_eq!(t.iter().map(|x| (x.titulo.as_str(), x.lista.as_str())).collect::<Vec<_>>(), [("Pagar luz", "Casa")]);
    }

    #[test]
    fn busca_global_acha_evento_e_esquece_ao_apagar() {
        let c = novo();
        let mut e = ev("Consulta", em(2026, 12, 16, 9, 0), em(2026, 12, 16, 10, 0), None);
        e.local = "Clínica São Lucas".into();
        let id = salvar(&c, &e, Alcance::Todos, None, 0).unwrap();
        assert_eq!(crate::launcher::buscar(&c, "clinica", 5).unwrap()[0].app, APP);
        apagar(&c, id, Alcance::Todos, None).unwrap();
        assert!(crate::launcher::buscar(&c, "clinica", 5).unwrap().is_empty());
    }

    #[test]
    fn com_fim_troca_until_e_count() {
        assert_eq!(com_fim("FREQ=DAILY;COUNT=5", em(2026, 12, 20, 6, 59)), "FREQ=DAILY;UNTIL=20261220T065900");
        assert!(regra_valida(&com_fim("FREQ=WEEKLY;UNTIL=20270101T000000;BYDAY=MO", em(2026, 12, 20, 0, 0)), em(2026, 12, 1, 9, 0)));
    }

    #[test]
    fn duracao_do_ics() {
        assert_eq!(ler_duracao("PT1H30M"), Some(90 * MIN));
        assert_eq!(ler_duracao("P1DT2H"), Some(DIA + 120 * MIN));
        assert_eq!(ler_duracao("-PT15M"), Some(-15 * MIN));
        assert_eq!(ler_duracao("P2W"), Some(14 * DIA));
        assert_eq!(ler_duracao("1H"), None);
    }

    #[test]
    fn exporta_e_importa_ics_com_repeticao_excecao_e_vez_alterada() {
        let c = novo();
        let mut e = ev("Aula; de, violão", em(2026, 12, 1, 19, 0), em(2026, 12, 1, 20, 0), Some("FREQ=WEEKLY;BYDAY=TU;COUNT=4"));
        e.notas = "levar\npartitura".into();
        e.lembrete_min = Some(15);
        let id = salvar(&c, &e, Alcance::Todos, None, 0).unwrap();
        apagar(&c, id, Alcance::Este, Some(em(2026, 12, 8, 19, 0))).unwrap();
        let mut mudou = ler(&c, id).unwrap().unwrap();
        mudou.inicio = em(2026, 12, 15, 20, 0);
        mudou.fim = em(2026, 12, 15, 21, 0);
        salvar(&c, &mudou, Alcance::Este, Some(em(2026, 12, 15, 19, 0)), 1).unwrap();
        salvar(&c, &Evento { dia_inteiro: true, ..ev("Férias", em(2026, 12, 24, 0, 0), em(2026, 12, 27, 0, 0), None) }, Alcance::Todos, None, 0).unwrap();
        let ics = exportar_agenda(&c, 1, 0).unwrap();
        assert!(ics.contains("SUMMARY:Aula\\; de\\, violão") && ics.contains("RECURRENCE-ID:") && ics.contains("DTSTART;VALUE=DATE:20261224"));
        assert!(ics.lines().all(|l| l.len() <= 75), "linhas dobradas");

        let antes = dias(&ocorrencias(&c, em(2026, 12, 1, 0, 0), em(2027, 1, 1, 0, 0)).unwrap());
        let nova = criar_agenda(&c, nome_do_ics(&ics).as_deref().unwrap_or("x"), "#000", None).unwrap();
        atualizar_agenda(&c, 1, "Pessoal", "#e2445c", false).unwrap();
        assert_eq!(importar_ics(&c, &ics, nova, 5).unwrap(), 3);
        let depois = ocorrencias(&c, em(2026, 12, 1, 0, 0), em(2027, 1, 1, 0, 0)).unwrap();
        assert_eq!(dias(&depois), antes);
        let aula = ler(&c, depois[0].evento_id).unwrap().unwrap();
        assert_eq!((aula.titulo.as_str(), aula.notas.as_str(), aula.lembrete_min), ("Aula; de, violão", "levar\npartitura", Some(15)));
        assert_eq!(agendas(&c).unwrap()[1].nome, "Pessoal");
    }

    #[test]
    fn importa_ics_de_fora_com_tzid_duracao_e_cancelado() {
        let c = novo();
        let ics = "BEGIN:VCALENDAR\r\nX-WR-CALNAME:Feriados\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20261225\r\nSUMMARY:Natal\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:b\r\nDTSTART;TZID=America/Sao_Paulo:20261216T100000\r\nDURATION:PT2H\r\nSUMMARY:Oficina com nome muito comprido que\r\n  continua na linha de baixo\r\nEND:VEVENT\r\n\
BEGIN:VEVENT\r\nUID:c\r\nDTSTART:20261216T150000Z\r\nDTEND:20261216T160000Z\r\nSTATUS:CANCELLED\r\nSUMMARY:Cancelado\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
        assert_eq!(nome_do_ics(ics).as_deref(), Some("Feriados"));
        assert_eq!(importar_ics(&c, ics, 1, 0).unwrap(), 2);
        let v = ocorrencias(&c, em(2026, 12, 1, 0, 0), em(2027, 1, 1, 0, 0)).unwrap();
        let oficina = v.iter().find(|o| o.titulo.starts_with("Oficina")).unwrap();
        assert!(oficina.titulo.ends_with("que continua na linha de baixo"));
        let sp = chrono_tz::America::Sao_Paulo.with_ymd_and_hms(2026, 12, 16, 10, 0, 0).unwrap().timestamp_millis();
        assert_eq!((oficina.inicio, oficina.fim - oficina.inicio), (sp, 120 * MIN));
        let natal = v.iter().find(|o| o.titulo == "Natal").unwrap();
        assert!(natal.dia_inteiro && natal.fim - natal.inicio == DIA);
        assert!(importar_ics(&c, "oi", 1, 0).is_err());
    }

    #[test]
    fn assinatura_troca_os_eventos_e_guarda_o_erro() {
        let c = novo();
        let a = criar_agenda(&c, "Time", "#000", Some("https://x/y.ics")).unwrap();
        let um = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:20261216T120000Z\r\nDTEND:20261216T130000Z\r\nSUMMARY:Jogo 1\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
        assert_eq!(atualizar_assinatura(&c, a, Ok(um.into()), 10).unwrap(), 1);
        assert_eq!(atualizar_assinatura(&c, a, Ok(um.replace("Jogo 1", "Jogo 2")), 20).unwrap(), 1);
        let v = ocorrencias(&c, em(2026, 12, 15, 0, 0), em(2026, 12, 18, 0, 0)).unwrap();
        assert_eq!(v.iter().map(|o| (o.titulo.as_str(), o.somente_leitura)).collect::<Vec<_>>(), [("Jogo 2", true)]);
        assert!(atualizar_assinatura(&c, a, Err("sem internet".into()), 30).is_err());
        let ag = agendas(&c).unwrap().into_iter().find(|x| x.id == a).unwrap();
        assert_eq!((ag.erro.as_deref(), ag.atualizada_em), (Some("sem internet"), Some(30)));
        assert_eq!(ocorrencias(&c, em(2026, 12, 15, 0, 0), em(2026, 12, 18, 0, 0)).unwrap().len(), 1, "erro mantém os eventos");
        assert!(baixar("ftp://x").is_err());
    }
}