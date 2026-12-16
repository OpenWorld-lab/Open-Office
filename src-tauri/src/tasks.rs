//! open-tasks: listas, tarefas, subtarefas, Kanban, repetição, lembretes e .md (specs/008).
use chrono::{DateTime, Days, Local, Months, NaiveDate, TimeZone};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::path::Path;

pub const APP: &str = "open-tasks";
pub const ADIAR: i64 = 10 * 60 * 1000;
pub const COLUNAS_PADRAO: [&str; 3] = ["A fazer", "Fazendo", "Feito"];

type R<T> = rusqlite::Result<T>;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Lista {
    pub id: i64,
    pub nome: String,
    /// Tarefas principais ainda não feitas.
    pub pendentes: i64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Coluna {
    pub id: i64,
    pub nome: String,
}

#[derive(Serialize, Debug, Clone)]
pub struct Tarefa {
    pub id: i64,
    pub lista_id: i64,
    pub lista: String,
    pub coluna_id: Option<i64>,
    pub pai_id: Option<i64>,
    pub titulo: String,
    pub notas: String,
    pub prazo: Option<i64>,
    pub prazo_com_hora: bool,
    pub lembrete: Option<i64>,
    pub repeticao: Option<String>,
    pub prioridade: i64,
    pub feita: bool,
    pub feita_em: Option<i64>,
    pub etiquetas: Vec<String>,
    pub sub_feitas: i64,
    pub sub_total: i64,
}

/// O que a pessoa edita no painel da tarefa.
#[derive(Deserialize, Debug, Clone, Default)]
pub struct Campos {
    pub titulo: String,
    pub notas: String,
    pub prazo: Option<i64>,
    pub prazo_com_hora: bool,
    pub lembrete: Option<i64>,
    pub repeticao: Option<String>,
    pub prioridade: i64,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Filtro {
    Hoje,
    Lista { id: i64, concluidas: bool },
    Etiqueta { nome: String },
}

/// Resultado de concluir: se repetiu, o novo prazo.
#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Conclusao {
    pub repetiu: bool,
    pub prazo: Option<i64>,
}

// ---------- datas ----------

fn local(ms: i64) -> DateTime<Local> {
    Local.timestamp_millis_opt(ms).earliest().unwrap_or_else(Local::now)
}

fn meia_noite(d: NaiveDate) -> i64 {
    let ingenua = d.and_hms_opt(0, 0, 0).expect("meia-noite existe");
    Local.from_local_datetime(&ingenua).earliest().map(|t| t.timestamp_millis()).unwrap_or(0)
}

pub fn inicio_do_dia(ms: i64) -> i64 {
    meia_noite(local(ms).date_naive())
}

pub fn fim_do_dia(ms: i64) -> i64 {
    meia_noite(local(ms).date_naive() + Days::new(1))
}

/// "diaria", "semanal", "mensal" ou "dias:N" (1 a 365).
pub fn repeticao_valida(r: &str) -> bool {
    matches!(r, "diaria" | "semanal" | "mensal")
        || r.strip_prefix("dias:").and_then(|n| n.parse::<u64>().ok()).is_some_and(|n| (1..=365).contains(&n))
}

/// A próxima data de uma repetição, mantendo a hora local.
pub fn proxima(ms: i64, repeticao: &str) -> Option<i64> {
    let ingenua = local(ms).naive_local();
    let nova = match repeticao {
        "diaria" => ingenua.checked_add_days(Days::new(1)),
        "semanal" => ingenua.checked_add_days(Days::new(7)),
        "mensal" => ingenua.checked_add_months(Months::new(1)),
        r => r.strip_prefix("dias:").and_then(|n| n.parse().ok()).and_then(|n| ingenua.checked_add_days(Days::new(n))),
    }?;
    Local.from_local_datetime(&nova).earliest().map(|t| t.timestamp_millis())
}

// ---------- listas e colunas ----------

pub fn listas(c: &Connection) -> R<Vec<Lista>> {
    let mut q = c.prepare(
        "SELECT l.id, l.nome, (SELECT count(*) FROM tarefas t WHERE t.lista_id = l.id AND t.pai_id IS NULL AND t.feita = 0)
         FROM listas l ORDER BY l.ordem, l.id",
    )?;
    let linhas = q.query_map([], |r| Ok(Lista { id: r.get(0)?, nome: r.get(1)?, pendentes: r.get(2)? }))?;
    linhas.collect()
}

pub fn contar_hoje(c: &Connection, agora: i64) -> R<i64> {
    c.query_row(
        "SELECT count(*) FROM tarefas WHERE feita = 0 AND pai_id IS NULL AND prazo < ?1",
        [fim_do_dia(agora)],
        |r| r.get(0),
    )
}

pub fn criar_lista(c: &Connection, nome: &str) -> R<i64> {
    let tx = c.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO listas (nome, ordem) VALUES (?1, (SELECT coalesce(max(ordem), 0) + 1 FROM listas))",
        [nome.trim()],
    )?;
    let id = tx.last_insert_rowid();
    for (i, col) in COLUNAS_PADRAO.iter().enumerate() {
        tx.execute("INSERT INTO colunas (lista_id, nome, ordem) VALUES (?1, ?2, ?3)", params![id, col, i as i64])?;
    }
    tx.commit()?;
    Ok(id)
}

pub fn renomear_lista(c: &Connection, id: i64, nome: &str) -> R<()> {
    c.execute("UPDATE listas SET nome = ?2 WHERE id = ?1", params![id, nome.trim()])?;
    Ok(())
}

pub fn apagar_lista(c: &Connection, id: i64) -> R<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute(
        "DELETE FROM busca WHERE app = ?1 AND item_id IN (SELECT id FROM tarefas WHERE lista_id = ?2)",
        params![APP, id],
    )?;
    tx.execute("DELETE FROM recentes WHERE app = ?1 AND item_id = ?2", params![APP, id])?;
    tx.execute("DELETE FROM listas WHERE id = ?1", [id])?;
    tx.commit()
}

pub fn colunas(c: &Connection, lista_id: i64) -> R<Vec<Coluna>> {
    let mut q = c.prepare("SELECT id, nome FROM colunas WHERE lista_id = ?1 ORDER BY ordem, id")?;
    let linhas = q.query_map([lista_id], |r| Ok(Coluna { id: r.get(0)?, nome: r.get(1)? }))?;
    linhas.collect()
}

fn ponta(c: &Connection, lista_id: i64, ultima: bool) -> R<Option<i64>> {
    let ordem = if ultima { "DESC" } else { "ASC" };
    c.query_row(
        &format!("SELECT id FROM colunas WHERE lista_id = ?1 ORDER BY ordem {ordem}, id {ordem} LIMIT 1"),
        [lista_id],
        |r| r.get(0),
    )
    .optional()
}

/// Nova coluna entra antes da última (a última sempre é a de concluídas).
pub fn criar_coluna(c: &Connection, lista_id: i64, nome: &str) -> R<i64> {
    let tx = c.unchecked_transaction()?;
    let ids: Vec<i64> = colunas(&tx, lista_id)?.into_iter().map(|c| c.id).collect();
    tx.execute("INSERT INTO colunas (lista_id, nome, ordem) VALUES (?1, ?2, 0)", params![lista_id, nome.trim()])?;
    let nova = tx.last_insert_rowid();
    let mut ordem = ids.clone();
    ordem.insert(ids.len().saturating_sub(1), nova);
    for (i, id) in ordem.iter().enumerate() {
        tx.execute("UPDATE colunas SET ordem = ?2 WHERE id = ?1", params![id, i as i64])?;
    }
    tx.commit()?;
    Ok(nova)
}

pub fn renomear_coluna(c: &Connection, id: i64, nome: &str) -> R<()> {
    c.execute("UPDATE colunas SET nome = ?2 WHERE id = ?1", params![id, nome.trim()])?;
    Ok(())
}

/// Apaga a coluna (precisa sobrar pelo menos 2); as tarefas dela vão para a primeira.
pub fn apagar_coluna(c: &Connection, id: i64) -> Result<(), String> {
    let e = |e: rusqlite::Error| e.to_string();
    let lista_id: i64 = c.query_row("SELECT lista_id FROM colunas WHERE id = ?1", [id], |r| r.get(0)).map_err(e)?;
    let todas = colunas(c, lista_id).map_err(e)?;
    if todas.len() <= 2 {
        return Err("o quadro precisa de pelo menos 2 colunas".into());
    }
    let destino = todas.iter().find(|x| x.id != id).map(|x| x.id);
    c.execute("UPDATE tarefas SET coluna_id = ?2 WHERE coluna_id = ?1", params![id, destino]).map_err(e)?;
    c.execute("DELETE FROM colunas WHERE id = ?1", [id]).map_err(e)?;
    Ok(())
}

pub fn reordenar_colunas(c: &Connection, ids: &[i64]) -> R<()> {
    let tx = c.unchecked_transaction()?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute("UPDATE colunas SET ordem = ?2 WHERE id = ?1", params![id, i as i64])?;
    }
    tx.commit()
}

// ---------- tarefas ----------

const CAMPOS: &str = "t.id, t.lista_id, l.nome, t.coluna_id, t.pai_id, t.titulo, t.notas, t.prazo, t.prazo_com_hora,
  t.lembrete, t.repeticao, t.prioridade, t.feita, t.feita_em,
  (SELECT count(*) FROM tarefas s WHERE s.pai_id = t.id AND s.feita = 1),
  (SELECT count(*) FROM tarefas s WHERE s.pai_id = t.id)";

fn consultar(c: &Connection, onde: &str, args: &[&dyn rusqlite::ToSql], ordem: &str) -> R<Vec<Tarefa>> {
    let mut q = c.prepare(&format!("SELECT {CAMPOS} FROM tarefas t JOIN listas l ON l.id = t.lista_id WHERE {onde} ORDER BY {ordem}"))?;
    let mut tarefas: Vec<Tarefa> = q
        .query_map(args, |r| {
            Ok(Tarefa {
                id: r.get(0)?,
                lista_id: r.get(1)?,
                lista: r.get(2)?,
                coluna_id: r.get(3)?,
                pai_id: r.get(4)?,
                titulo: r.get(5)?,
                notas: r.get(6)?,
                prazo: r.get(7)?,
                prazo_com_hora: r.get(8)?,
                lembrete: r.get(9)?,
                repeticao: r.get(10)?,
                prioridade: r.get(11)?,
                feita: r.get(12)?,
                feita_em: r.get(13)?,
                etiquetas: vec![],
                sub_feitas: r.get(14)?,
                sub_total: r.get(15)?,
            })
        })?
        .collect::<R<_>>()?;
    let mut et = c.prepare(
        "SELECT e.nome FROM etiquetas e JOIN tarefas_etiquetas te ON te.etiqueta_id = e.id
         WHERE te.tarefa_id = ?1 ORDER BY e.nome COLLATE NOCASE",
    )?;
    for t in &mut tarefas {
        t.etiquetas = et.query_map([t.id], |r| r.get(0))?.collect::<R<_>>()?;
    }
    Ok(tarefas)
}

pub fn tarefas(c: &Connection, filtro: &Filtro, agora: i64) -> R<Vec<Tarefa>> {
    match filtro {
        Filtro::Hoje => consultar(
            c,
            "t.pai_id IS NULL AND t.feita = 0 AND t.prazo < ?1",
            &[&fim_do_dia(agora)],
            "t.prazo, t.prioridade DESC, t.ordem",
        ),
        Filtro::Lista { id, concluidas } => consultar(
            c,
            &format!("t.pai_id IS NULL AND t.lista_id = ?1 {}", if *concluidas { "" } else { "AND t.feita = 0" }),
            &[id],
            "t.feita, t.ordem, t.id",
        ),
        Filtro::Etiqueta { nome } => consultar(
            c,
            "t.feita = 0 AND t.id IN (SELECT te.tarefa_id FROM tarefas_etiquetas te JOIN etiquetas e ON e.id = te.etiqueta_id WHERE e.nome = ?1)",
            &[nome],
            "t.prazo IS NULL, t.prazo, t.ordem",
        ),
    }
}

pub fn tarefa(c: &Connection, id: i64) -> R<Option<Tarefa>> {
    Ok(consultar(c, "t.id = ?1", &[&id], "t.id")?.pop())
}

pub fn subtarefas(c: &Connection, pai_id: i64) -> R<Vec<Tarefa>> {
    consultar(c, "t.pai_id = ?1", &[&pai_id], "t.ordem, t.id")
}

fn indexar(c: &Connection, id: i64) -> R<()> {
    c.execute("DELETE FROM busca WHERE app = ?1 AND item_id = ?2", params![APP, id])?;
    c.execute(
        "INSERT INTO busca (app, item_id, titulo, texto) SELECT ?1, id, titulo, notas FROM tarefas WHERE id = ?2",
        params![APP, id],
    )?;
    Ok(())
}

/// Cria a tarefa no fim da lista (ou da tarefa mãe, se for subtarefa).
pub fn criar(c: &Connection, lista_id: i64, pai_id: Option<i64>, titulo: &str, prazo: Option<i64>, agora: i64) -> R<i64> {
    let lista_id = match pai_id {
        Some(p) => c.query_row("SELECT lista_id FROM tarefas WHERE id = ?1", [p], |r| r.get(0))?,
        None => lista_id,
    };
    let coluna = if pai_id.is_none() { ponta(c, lista_id, false)? } else { None };
    c.execute(
        "INSERT INTO tarefas (lista_id, coluna_id, pai_id, titulo, prazo, ordem, criada_em, alterada_em)
         VALUES (?1, ?2, ?3, ?4, ?5,
           (SELECT coalesce(max(ordem), 0) + 1 FROM tarefas WHERE lista_id = ?1 AND pai_id IS ?3), ?6, ?6)",
        params![lista_id, coluna, pai_id, titulo.trim(), prazo, agora],
    )?;
    let id = c.last_insert_rowid();
    indexar(c, id)?;
    Ok(id)
}

pub fn atualizar(c: &Connection, id: i64, campos: &Campos, agora: i64) -> Result<(), String> {
    let e = |e: rusqlite::Error| e.to_string();
    if campos.titulo.trim().is_empty() {
        return Err("a tarefa precisa de um título".into());
    }
    if let Some(r) = &campos.repeticao {
        if !repeticao_valida(r) {
            return Err("repetição inválida".into());
        }
    }
    let antes: Option<i64> = c.query_row("SELECT lembrete FROM tarefas WHERE id = ?1", [id], |r| r.get(0)).map_err(e)?;
    c.execute(
        "UPDATE tarefas SET titulo = ?2, notas = ?3, prazo = ?4, prazo_com_hora = ?5, lembrete = ?6, repeticao = ?7,
           prioridade = ?8, alterada_em = ?9, aviso = CASE WHEN ?10 THEN 0 ELSE aviso END WHERE id = ?1",
        params![
            id,
            campos.titulo.trim(),
            campos.notas,
            campos.prazo,
            campos.prazo_com_hora,
            campos.lembrete,
            campos.repeticao,
            campos.prioridade.clamp(0, 3),
            agora,
            antes != campos.lembrete
        ],
    )
    .map_err(e)?;
    indexar(c, id).map_err(e)
}

/// Marca como feita ou não. Tarefa que repete não fica feita: pula para a próxima data.
pub fn concluir(c: &Connection, id: i64, feita: bool, agora: i64) -> R<Conclusao> {
    let (lista_id, pai, prazo, lembrete, repeticao): (i64, Option<i64>, Option<i64>, Option<i64>, Option<String>) = c.query_row(
        "SELECT lista_id, pai_id, prazo, lembrete, repeticao FROM tarefas WHERE id = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
    )?;
    let tx = c.unchecked_transaction()?;
    if let (true, Some(rep), None) = (feita, repeticao.as_deref(), pai) {
        let base = prazo.or(lembrete).unwrap_or(agora);
        let hoje = inicio_do_dia(agora);
        let mut nova = proxima(base, rep).unwrap_or(base);
        for _ in 0..2000 {
            if nova >= hoje && nova > base {
                break;
            }
            nova = proxima(nova, rep).unwrap_or(nova + 1);
        }
        let delta = nova - base;
        tx.execute(
            "UPDATE tarefas SET prazo = prazo + ?2, lembrete = lembrete + ?2, aviso = 0, feita = 0, feita_em = NULL,
               coluna_id = ?3, alterada_em = ?4 WHERE id = ?1",
            params![id, delta, ponta(&tx, lista_id, false)?, agora],
        )?;
        tx.execute("UPDATE tarefas SET feita = 0, feita_em = NULL WHERE pai_id = ?1", [id])?;
        tx.commit()?;
        return Ok(Conclusao { repetiu: true, prazo: prazo.map(|p| p + delta) });
    }
    let coluna = if pai.is_some() { None } else { ponta(&tx, lista_id, feita)? };
    tx.execute(
        "UPDATE tarefas SET feita = ?2, feita_em = ?3, coluna_id = coalesce(?4, coluna_id), alterada_em = ?5 WHERE id = ?1",
        params![id, feita, feita.then_some(agora), coluna, agora],
    )?;
    tx.commit()?;
    Ok(Conclusao { repetiu: false, prazo })
}

/// Reordena tarefas: cada id recebe a posição em que veio.
pub fn reordenar(c: &Connection, ids: &[i64]) -> R<()> {
    let tx = c.unchecked_transaction()?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute("UPDATE tarefas SET ordem = ?2 WHERE id = ?1", params![id, i as i64])?;
    }
    tx.commit()
}

/// Kanban: põe a tarefa na coluna (na ordem dada). Ir para a última conclui; sair dela reabre.
pub fn mover_para_coluna(c: &Connection, id: i64, coluna_id: i64, ordem: &[i64], agora: i64) -> R<Conclusao> {
    let lista_id: i64 = c.query_row("SELECT lista_id FROM colunas WHERE id = ?1", [coluna_id], |r| r.get(0))?;
    let ultima = ponta(c, lista_id, true)? == Some(coluna_id);
    let feita: bool = c.query_row("SELECT feita FROM tarefas WHERE id = ?1", [id], |r| r.get(0))?;
    c.execute("UPDATE tarefas SET coluna_id = ?2, alterada_em = ?3 WHERE id = ?1", params![id, coluna_id, agora])?;
    reordenar(c, ordem)?;
    if ultima != feita {
        let r = concluir(c, id, ultima, agora)?;
        if !r.repetiu {
            c.execute("UPDATE tarefas SET coluna_id = ?2 WHERE id = ?1", params![id, coluna_id])?;
        }
        return Ok(r);
    }
    Ok(Conclusao { repetiu: false, prazo: None })
}

pub fn mover_para_lista(c: &Connection, id: i64, lista_id: i64) -> R<()> {
    let coluna = ponta(c, lista_id, false)?;
    let tx = c.unchecked_transaction()?;
    tx.execute(
        "UPDATE tarefas SET lista_id = ?2, coluna_id = CASE WHEN feita THEN ?4 ELSE ?3 END,
           ordem = (SELECT coalesce(max(ordem), 0) + 1 FROM tarefas WHERE lista_id = ?2 AND pai_id IS NULL)
         WHERE id = ?1",
        params![id, lista_id, coluna, ponta(&tx, lista_id, true)?],
    )?;
    tx.execute("UPDATE tarefas SET lista_id = ?2 WHERE pai_id = ?1", params![id, lista_id])?;
    tx.commit()
}

pub fn apagar(c: &Connection, id: i64) -> R<()> {
    c.execute(
        "DELETE FROM busca WHERE app = ?1 AND item_id IN (SELECT id FROM tarefas WHERE id = ?2 OR pai_id = ?2)",
        params![APP, id],
    )?;
    c.execute("DELETE FROM tarefas WHERE id = ?1", [id])?;
    Ok(())
}

pub fn definir_etiquetas(c: &Connection, id: i64, nomes: &[String]) -> R<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute("DELETE FROM tarefas_etiquetas WHERE tarefa_id = ?1", [id])?;
    let unicos: BTreeSet<String> =
        nomes.iter().map(|n| n.trim().trim_start_matches('#').trim().to_string()).filter(|n| !n.is_empty()).collect();
    for nome in unicos {
        tx.execute("INSERT OR IGNORE INTO etiquetas (nome) VALUES (?1)", [&nome])?;
        tx.execute(
            "INSERT INTO tarefas_etiquetas (tarefa_id, etiqueta_id) SELECT ?1, id FROM etiquetas WHERE nome = ?2",
            params![id, nome],
        )?;
    }
    tx.execute(
        "DELETE FROM etiquetas WHERE id NOT IN (SELECT etiqueta_id FROM notas_etiquetas)
         AND id NOT IN (SELECT etiqueta_id FROM tarefas_etiquetas)",
        [],
    )?;
    tx.commit()
}

pub fn etiquetas(c: &Connection) -> R<Vec<(String, i64)>> {
    let mut q = c.prepare(
        "SELECT e.nome, count(t.id) FROM etiquetas e
         JOIN tarefas_etiquetas te ON te.etiqueta_id = e.id
         JOIN tarefas t ON t.id = te.tarefa_id AND t.feita = 0
         GROUP BY e.id ORDER BY e.nome COLLATE NOCASE",
    )?;
    let linhas = q.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    linhas.collect()
}

// ---------- lembretes ----------

/// Lembretes que chegaram na hora: passam para "na tela" e voltam para avisar.
pub fn lembretes_chegando(c: &Connection, agora: i64) -> R<Vec<Tarefa>> {
    let novas = consultar(c, "t.aviso = 0 AND t.feita = 0 AND t.lembrete <= ?1", &[&agora], "t.lembrete")?;
    for t in &novas {
        c.execute("UPDATE tarefas SET aviso = 1 WHERE id = ?1", [t.id])?;
    }
    Ok(novas)
}

/// Lembretes na tela, esperando Concluir, Adiar ou Dispensar.
pub fn lembretes_na_tela(c: &Connection) -> R<Vec<Tarefa>> {
    consultar(c, "t.aviso = 1 AND t.feita = 0", &[], "t.lembrete")
}

pub fn adiar(c: &Connection, id: i64, agora: i64) -> R<()> {
    c.execute("UPDATE tarefas SET lembrete = ?2, aviso = 0 WHERE id = ?1", params![id, agora + ADIAR])?;
    Ok(())
}

pub fn dispensar(c: &Connection, id: i64) -> R<()> {
    c.execute("UPDATE tarefas SET aviso = 2 WHERE id = ?1", [id])?;
    Ok(())
}

// ---------- exportar / importar ----------

pub fn exportar_lista(c: &Connection, id: i64, arquivo: &Path) -> Result<(), String> {
    let e = |e: rusqlite::Error| e.to_string();
    let nome: String = c.query_row("SELECT nome FROM listas WHERE id = ?1", [id], |r| r.get(0)).map_err(e)?;
    let mut md = format!("# {nome}\n\n");
    for t in tarefas(c, &Filtro::Lista { id, concluidas: true }, 0).map_err(e)? {
        md.push_str(&format!("- [{}] {}\n", if t.feita { "x" } else { " " }, t.titulo));
        for s in subtarefas(c, t.id).map_err(e)? {
            md.push_str(&format!("  - [{}] {}\n", if s.feita { "x" } else { " " }, s.titulo));
        }
    }
    std::fs::write(arquivo, md).map_err(|e| e.to_string())
}

/// Lê um .md: o primeiro `# título` vira o nome da lista; itens com recuo viram subtarefas.
pub fn importar_lista(c: &Connection, arquivo: &Path, agora: i64) -> Result<i64, String> {
    let e = |e: rusqlite::Error| e.to_string();
    let bytes = std::fs::read(arquivo).map_err(|e| format!("não consegui ler {}: {e}", arquivo.display()))?;
    let texto = String::from_utf8_lossy(&bytes);
    let nome = texto
        .lines()
        .find_map(|l| l.trim().strip_prefix("# ").map(|n| n.trim().to_string()))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| arquivo.file_stem().and_then(|s| s.to_str()).unwrap_or("Lista importada").to_string());
    let lista = criar_lista(c, &nome).map_err(e)?;
    let mut ultima: Option<i64> = None;
    for linha in texto.lines() {
        let recuo = linha.len() - linha.trim_start().len();
        let l = linha.trim_start();
        let Some(item) = l.strip_prefix("- ").or_else(|| l.strip_prefix("* ")).or_else(|| l.strip_prefix("+ ")) else { continue };
        let (feita, titulo) = if let Some(t) = item.strip_prefix("[x] ").or_else(|| item.strip_prefix("[X] ")) {
            (true, t)
        } else {
            (false, item.strip_prefix("[ ] ").unwrap_or(item))
        };
        if titulo.trim().is_empty() {
            continue;
        }
        let pai = if recuo >= 2 { ultima } else { None };
        let id = criar(c, lista, pai, titulo, None, agora).map_err(e)?;
        if feita {
            concluir(c, id, true, agora).map_err(e)?;
        }
        if pai.is_none() {
            ultima = Some(id);
        }
    }
    Ok(lista)
}
#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }
    fn em(a: i32, m: u32, d: u32, h: u32, min: u32) -> i64 {
        Local.with_ymd_and_hms(a, m, d, h, min, 0).earliest().unwrap().timestamp_millis()
    }
    fn titulos(v: &[Tarefa]) -> Vec<&str> {
        v.iter().map(|t| t.titulo.as_str()).collect()
    }

    #[test]
    fn lista_nova_vem_com_as_tres_colunas() {
        let c = novo();
        let l = criar_lista(&c, "Casa").unwrap();
        let nomes: Vec<_> = colunas(&c, l).unwrap().into_iter().map(|c| c.nome).collect();
        assert_eq!(nomes, COLUNAS_PADRAO);
        criar_coluna(&c, l, "Esperando").unwrap();
        let nomes: Vec<_> = colunas(&c, l).unwrap().into_iter().map(|c| c.nome).collect();
        assert_eq!(nomes, ["A fazer", "Fazendo", "Esperando", "Feito"], "nova coluna entra antes da última");
    }

    #[test]
    fn hoje_tem_atrasadas_e_de_hoje_mas_nao_amanha_nem_subtarefas() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let agora = em(2026, 12, 15, 10, 0);
        criar(&c, l, None, "Ontem", Some(em(2026, 12, 14, 0, 0)), agora).unwrap();
        let hoje = criar(&c, l, None, "Hoje 23h", Some(em(2026, 12, 15, 23, 0)), agora).unwrap();
        criar(&c, l, None, "Amanhã", Some(em(2026, 12, 16, 0, 0)), agora).unwrap();
        criar(&c, l, None, "Sem prazo", None, agora).unwrap();
        criar(&c, l, Some(hoje), "Sub", Some(em(2026, 12, 15, 9, 0)), agora).unwrap();
        assert_eq!(titulos(&tarefas(&c, &Filtro::Hoje, agora).unwrap()), ["Ontem", "Hoje 23h"]);
        assert_eq!(contar_hoje(&c, agora).unwrap(), 2);
    }

    #[test]
    fn concluir_some_da_lista_e_vai_para_a_ultima_coluna() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let a = criar(&c, l, None, "A", None, 0).unwrap();
        criar(&c, l, None, "B", None, 0).unwrap();
        concluir(&c, a, true, 5).unwrap();
        assert_eq!(titulos(&tarefas(&c, &Filtro::Lista { id: l, concluidas: false }, 0).unwrap()), ["B"]);
        assert_eq!(titulos(&tarefas(&c, &Filtro::Lista { id: l, concluidas: true }, 0).unwrap()), ["B", "A"]);
        let cols = colunas(&c, l).unwrap();
        let t = tarefa(&c, a).unwrap().unwrap();
        assert_eq!((t.coluna_id, t.feita_em), (Some(cols[2].id), Some(5)));
        concluir(&c, a, false, 6).unwrap();
        assert_eq!(tarefa(&c, a).unwrap().unwrap().coluna_id, Some(cols[0].id));
        assert_eq!(listas(&c).unwrap()[0].pendentes, 2);
    }

    #[test]
    fn kanban_ultima_coluna_conclui_e_sair_dela_reabre() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let cols = colunas(&c, l).unwrap();
        let a = criar(&c, l, None, "A", None, 0).unwrap();
        mover_para_coluna(&c, a, cols[1].id, &[a], 1).unwrap();
        assert!(!tarefa(&c, a).unwrap().unwrap().feita);
        mover_para_coluna(&c, a, cols[2].id, &[a], 2).unwrap();
        let t = tarefa(&c, a).unwrap().unwrap();
        assert!(t.feita && t.coluna_id == Some(cols[2].id));
        mover_para_coluna(&c, a, cols[1].id, &[a], 3).unwrap();
        let t = tarefa(&c, a).unwrap().unwrap();
        assert!(!t.feita && t.coluna_id == Some(cols[1].id));
    }

    #[test]
    fn apagar_coluna_manda_tarefas_para_a_primeira_e_deixa_pelo_menos_duas() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let cols = colunas(&c, l).unwrap();
        let a = criar(&c, l, None, "A", None, 0).unwrap();
        mover_para_coluna(&c, a, cols[1].id, &[a], 1).unwrap();
        apagar_coluna(&c, cols[1].id).unwrap();
        assert_eq!(tarefa(&c, a).unwrap().unwrap().coluna_id, Some(cols[0].id));
        assert!(apagar_coluna(&c, cols[0].id).is_err());
    }

    #[test]
    fn repeticoes_mantem_a_hora_e_o_dia_do_mes() {
        let base = em(2026, 1, 31, 9, 30);
        assert_eq!(proxima(base, "diaria"), Some(em(2026, 2, 1, 9, 30)));
        assert_eq!(proxima(base, "semanal"), Some(em(2026, 2, 7, 9, 30)));
        assert_eq!(proxima(base, "mensal"), Some(em(2026, 2, 28, 9, 30)));
        assert_eq!(proxima(base, "dias:3"), Some(em(2026, 2, 3, 9, 30)));
        assert!(repeticao_valida("dias:30") && !repeticao_valida("dias:0") && !repeticao_valida("anual"));
    }

    #[test]
    fn concluir_tarefa_que_repete_pula_para_a_proxima_e_reabre_subtarefas() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let agora = em(2026, 12, 15, 10, 0);
        let t = criar(&c, l, None, "Regar", Some(em(2026, 12, 10, 8, 0)), agora).unwrap();
        let s = criar(&c, l, Some(t), "Sub", None, agora).unwrap();
        concluir(&c, s, true, agora).unwrap();
        let campos = Campos {
            titulo: "Regar".into(),
            prazo: Some(em(2026, 12, 10, 8, 0)),
            prazo_com_hora: true,
            lembrete: Some(em(2026, 12, 10, 7, 45)),
            repeticao: Some("dias:2".into()),
            ..Default::default()
        };
        atualizar(&c, t, &campos, agora).unwrap();
        let r = concluir(&c, t, true, agora).unwrap();
        assert_eq!(r, Conclusao { repetiu: true, prazo: Some(em(2026, 12, 16, 8, 0)) }, "pula datas passadas, cai a partir de hoje");
        let x = tarefa(&c, t).unwrap().unwrap();
        assert!(!x.feita);
        assert_eq!(x.lembrete, Some(em(2026, 12, 16, 7, 45)), "o lembrete anda junto");
        assert!(!tarefa(&c, s).unwrap().unwrap().feita, "subtarefas voltam a ficar por fazer");
    }

    #[test]
    fn lembrete_avisa_uma_vez_adia_e_dispensa() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let t = criar(&c, l, None, "Ligar", None, 0).unwrap();
        atualizar(&c, t, &Campos { titulo: "Ligar".into(), lembrete: Some(100), ..Default::default() }, 0).unwrap();
        assert!(lembretes_chegando(&c, 99).unwrap().is_empty());
        assert_eq!(titulos(&lembretes_chegando(&c, 100).unwrap()), ["Ligar"]);
        assert!(lembretes_chegando(&c, 200).unwrap().is_empty(), "não avisa duas vezes");
        assert_eq!(lembretes_na_tela(&c).unwrap().len(), 1);
        adiar(&c, t, 1000).unwrap();
        assert!(lembretes_na_tela(&c).unwrap().is_empty());
        assert_eq!(lembretes_chegando(&c, 1000 + ADIAR).unwrap().len(), 1);
        dispensar(&c, t).unwrap();
        assert!(lembretes_na_tela(&c).unwrap().is_empty());
    }

    #[test]
    fn subtarefas_contam_e_mover_de_lista_leva_junto() {
        let c = novo();
        let l1 = criar_lista(&c, "Um").unwrap();
        let l2 = criar_lista(&c, "Dois").unwrap();
        let t = criar(&c, l1, None, "Mãe", None, 0).unwrap();
        let s1 = criar(&c, l1, Some(t), "S1", None, 0).unwrap();
        criar(&c, l1, Some(t), "S2", None, 0).unwrap();
        concluir(&c, s1, true, 1).unwrap();
        let x = tarefa(&c, t).unwrap().unwrap();
        assert_eq!((x.sub_feitas, x.sub_total), (1, 2));
        mover_para_lista(&c, t, l2).unwrap();
        assert!(subtarefas(&c, t).unwrap().iter().all(|s| s.lista_id == l2));
        assert_eq!(tarefa(&c, t).unwrap().unwrap().coluna_id, Some(colunas(&c, l2).unwrap()[0].id));
    }

    #[test]
    fn busca_global_acha_tarefa_e_esquece_quando_apaga() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let t = criar(&c, l, None, "Pagar conta de luz", None, 0).unwrap();
        let campos = Campos { titulo: "Pagar conta de luz".into(), notas: "vence dia 20".into(), ..Default::default() };
        atualizar(&c, t, &campos, 0).unwrap();
        assert_eq!(crate::launcher::buscar(&c, "vence", 10).unwrap()[0].app, APP);
        apagar(&c, t).unwrap();
        assert!(crate::launcher::buscar(&c, "luz", 10).unwrap().is_empty());
    }

    #[test]
    fn etiquetas_de_tarefa_nao_apagam_as_das_notas() {
        let c = novo();
        let l = criar_lista(&c, "L").unwrap();
        let t = criar(&c, l, None, "T", None, 0).unwrap();
        let n = crate::notes::criar(&c, None, "# N", 0).unwrap();
        crate::notes::definir_etiquetas(&c, n, &["casa".into()]).unwrap();
        definir_etiquetas(&c, t, &["casa".into()]).unwrap();
        crate::notes::definir_etiquetas(&c, n, &[]).unwrap();
        assert_eq!(etiquetas(&c).unwrap(), [("casa".to_string(), 1)]);
        assert_eq!(titulos(&tarefas(&c, &Filtro::Etiqueta { nome: "casa".into() }, 0).unwrap()), ["T"]);
    }

    #[test]
    fn exporta_e_importa_md_com_checkboxes() {
        let dir = tempfile::tempdir().unwrap();
        let c = novo();
        let l = criar_lista(&c, "Mudança").unwrap();
        let t = criar(&c, l, None, "Caixas", None, 0).unwrap();
        let s = criar(&c, l, Some(t), "Comprar fita", None, 0).unwrap();
        concluir(&c, s, true, 1).unwrap();
        let f = criar(&c, l, None, "Contratar frete", None, 0).unwrap();
        concluir(&c, f, true, 1).unwrap();
        let arq = dir.path().join("mudanca.md");
        exportar_lista(&c, l, &arq).unwrap();
        let md = std::fs::read_to_string(&arq).unwrap();
        assert_eq!(md, "# Mudança\n\n- [ ] Caixas\n  - [x] Comprar fita\n- [x] Contratar frete\n");
        let nova = importar_lista(&c, &arq, 2).unwrap();
        let ts = tarefas(&c, &Filtro::Lista { id: nova, concluidas: true }, 0).unwrap();
        assert_eq!(titulos(&ts), ["Caixas", "Contratar frete"]);
        assert!(ts[1].feita);
        let sub = subtarefas(&c, ts[0].id).unwrap();
        assert_eq!((sub[0].titulo.as_str(), sub[0].feita), ("Comprar fita", true));
        assert_eq!(listas(&c).unwrap().last().unwrap().nome, "Mudança");
    }
}