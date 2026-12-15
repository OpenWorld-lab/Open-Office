//! open-notes: pastas, notas, versões, lixeira, etiquetas, anexos e .md (specs/007).
use rusqlite::{params, params_from_iter, Connection, OptionalExtension, ToSql};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

pub const APP: &str = "open-notes";
/// No máximo uma versão a cada 10 minutos.
pub const INTERVALO_VERSAO: i64 = 10 * 60 * 1000;
pub const MAX_VERSOES: i64 = 50;
pub const DIAS_LIXEIRA: i64 = 30;
const DIA: i64 = 24 * 60 * 60 * 1000;
const IMAGENS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"];

type R<T> = rusqlite::Result<T>;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Pasta {
    pub id: i64,
    pub pai_id: Option<i64>,
    pub nome: String,
    /// Notas (fora da lixeira) direto nesta pasta.
    pub notas: i64,
}

#[derive(Serialize, Debug, Clone)]
pub struct Resumo {
    pub id: i64,
    pub titulo: String,
    pub trecho: String,
    pub fixada: bool,
    pub pasta_id: Option<i64>,
    pub alterada_em: i64,
    pub apagada_em: Option<i64>,
}

#[derive(Serialize, Debug, Clone)]
pub struct Nota {
    pub id: i64,
    pub titulo: String,
    pub texto: String,
    pub pasta_id: Option<i64>,
    pub fixada: bool,
    pub etiquetas: Vec<String>,
    pub criada_em: i64,
    pub alterada_em: i64,
    pub apagada_em: Option<i64>,
}

#[derive(Serialize, Debug, Clone)]
pub struct Versao {
    pub id: i64,
    pub texto: String,
    pub criada_em: i64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Etiqueta {
    pub nome: String,
    pub notas: i64,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(tag = "tipo", rename_all = "lowercase")]
pub enum Filtro {
    Todas,
    Fixadas,
    Lixeira,
    Pasta { id: i64 },
    Etiqueta { nome: String },
}

// ---------- texto ----------

fn sem_marcacao(linha: &str) -> String {
    let l = linha.trim_start();
    let l = l.trim_start_matches(|c| c == '#' || c == '>').trim_start();
    let l = l
        .strip_prefix("- [ ] ")
        .or_else(|| l.strip_prefix("- [x] "))
        .or_else(|| l.strip_prefix("- "))
        .or_else(|| l.strip_prefix("* "))
        .unwrap_or(l);
    l.chars().filter(|c| !matches!(c, '*' | '_' | '`' | '~')).collect::<String>().trim().to_string()
}

fn cortar(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        s.to_string()
    } else {
        s.chars().take(max).collect::<String>().trim_end().to_string() + "…"
    }
}

/// O título é a primeira linha com texto, sem a marcação.
pub fn titulo_de(texto: &str) -> String {
    texto
        .lines()
        .map(sem_marcacao)
        .find(|l| !l.is_empty())
        .map(|l| cortar(&l, 120))
        .unwrap_or_default()
}

/// O trecho da lista: o texto depois do título, numa linha só.
pub fn trecho_de(texto: &str) -> String {
    let resto: Vec<String> = texto
        .lines()
        .map(sem_marcacao)
        .filter(|l| !l.is_empty() && !l.starts_with("!["))
        .skip(1)
        .take(4)
        .collect();
    cortar(&resto.join(" "), 140)
}

// ---------- pastas ----------

pub fn listar_pastas(c: &Connection) -> R<Vec<Pasta>> {
    let mut q = c.prepare(
        "SELECT p.id, p.pai_id, p.nome,
           (SELECT count(*) FROM notas n WHERE n.pasta_id = p.id AND n.apagada_em IS NULL)
         FROM pastas p ORDER BY p.ordem, p.nome COLLATE NOCASE",
    )?;
    let linhas = q.query_map([], |r| Ok(Pasta { id: r.get(0)?, pai_id: r.get(1)?, nome: r.get(2)?, notas: r.get(3)? }))?;
    linhas.collect()
}

pub fn criar_pasta(c: &Connection, nome: &str, pai_id: Option<i64>) -> R<i64> {
    c.execute("INSERT INTO pastas (pai_id, nome) VALUES (?1, ?2)", params![pai_id, nome.trim()])?;
    Ok(c.last_insert_rowid())
}

pub fn renomear_pasta(c: &Connection, id: i64, nome: &str) -> R<()> {
    c.execute("UPDATE pastas SET nome = ?2 WHERE id = ?1", params![id, nome.trim()])?;
    Ok(())
}

const SUBPASTAS: &str = "WITH RECURSIVE sub(id) AS (SELECT ?1 UNION ALL SELECT p.id FROM pastas p JOIN sub ON p.pai_id = sub.id) SELECT id FROM sub";

/// Apaga a pasta e as subpastas; as notas delas vão para a lixeira.
pub fn apagar_pasta(c: &Connection, id: i64, agora: i64) -> R<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute(
        &format!("DELETE FROM busca WHERE app = '{APP}' AND item_id IN (SELECT id FROM notas WHERE pasta_id IN ({SUBPASTAS}))"),
        [id],
    )?;
    tx.execute(
        &format!("UPDATE notas SET apagada_em = ?2 WHERE apagada_em IS NULL AND pasta_id IN ({SUBPASTAS})"),
        params![id, agora],
    )?;
    tx.execute("DELETE FROM pastas WHERE id = ?1", [id])?;
    tx.commit()
}

// ---------- notas ----------

fn indexar(c: &Connection, id: i64) -> R<()> {
    c.execute("DELETE FROM busca WHERE app = ?1 AND item_id = ?2", params![APP, id])?;
    c.execute(
        "INSERT INTO busca (app, item_id, titulo, texto)
         SELECT ?1, id, titulo, texto FROM notas WHERE id = ?2 AND apagada_em IS NULL",
        params![APP, id],
    )?;
    Ok(())
}

pub fn listar(c: &Connection, filtro: &Filtro, busca: Option<&str>) -> R<Vec<Resumo>> {
    let mut onde: Vec<String> = vec![];
    let mut args: Vec<Box<dyn ToSql>> = vec![];
    let mut arg = |onde: &mut Vec<String>, sql: &str, v: Box<dyn ToSql>| {
        args.push(v);
        onde.push(sql.replace('?', &format!("?{}", args.len())));
    };
    let lixeira = matches!(filtro, Filtro::Lixeira);
    onde.push(if lixeira { "n.apagada_em IS NOT NULL".into() } else { "n.apagada_em IS NULL".into() });
    match filtro {
        Filtro::Todas | Filtro::Lixeira => {}
        Filtro::Fixadas => onde.push("n.fixada = 1".into()),
        Filtro::Pasta { id } => {
            let sub = SUBPASTAS.replace("?1", "?");
            arg(&mut onde, &format!("n.pasta_id IN ({sub})"), Box::new(*id));
        }
        Filtro::Etiqueta { nome } => arg(
            &mut onde,
            "n.id IN (SELECT ne.nota_id FROM notas_etiquetas ne JOIN etiquetas e ON e.id = ne.etiqueta_id WHERE e.nome = ?)",
            Box::new(nome.clone()),
        ),
    }
    if let Some(b) = busca.map(str::trim).filter(|b| !b.is_empty()) {
        if lixeira {
            arg(&mut onde, "(n.titulo || ' ' || n.texto) LIKE ?", Box::new(format!("%{b}%")));
        } else if let Some(q) = crate::launcher::consulta_fts(b) {
            arg(&mut onde, "n.id IN (SELECT item_id FROM busca WHERE busca MATCH ? AND app = 'open-notes')", Box::new(q));
        }
    }
    let ordem = if lixeira { "n.apagada_em DESC" } else { "n.fixada DESC, n.alterada_em DESC" };
    let sql = format!(
        "SELECT n.id, n.titulo, n.texto, n.fixada, n.pasta_id, n.alterada_em, n.apagada_em
         FROM notas n WHERE {} ORDER BY {ordem}",
        onde.join(" AND ")
    );
    let mut q = c.prepare(&sql)?;
    let linhas = q.query_map(params_from_iter(args.iter()), |r| {
        let texto: String = r.get(2)?;
        Ok(Resumo {
            id: r.get(0)?,
            titulo: r.get(1)?,
            trecho: trecho_de(&texto),
            fixada: r.get(3)?,
            pasta_id: r.get(4)?,
            alterada_em: r.get(5)?,
            apagada_em: r.get(6)?,
        })
    })?;
    linhas.collect()
}

pub fn ler(c: &Connection, id: i64) -> R<Option<Nota>> {
    let nota = c
        .query_row(
            "SELECT id, titulo, texto, pasta_id, fixada, criada_em, alterada_em, apagada_em FROM notas WHERE id = ?1",
            [id],
            |r| {
                Ok(Nota {
                    id: r.get(0)?,
                    titulo: r.get(1)?,
                    texto: r.get(2)?,
                    pasta_id: r.get(3)?,
                    fixada: r.get(4)?,
                    etiquetas: vec![],
                    criada_em: r.get(5)?,
                    alterada_em: r.get(6)?,
                    apagada_em: r.get(7)?,
                })
            },
        )
        .optional()?;
    let Some(mut nota) = nota else { return Ok(None) };
    let mut q = c.prepare(
        "SELECT e.nome FROM etiquetas e JOIN notas_etiquetas ne ON ne.etiqueta_id = e.id
         WHERE ne.nota_id = ?1 ORDER BY e.nome COLLATE NOCASE",
    )?;
    nota.etiquetas = q.query_map([id], |r| r.get(0))?.collect::<R<_>>()?;
    Ok(Some(nota))
}

pub fn criar(c: &Connection, pasta_id: Option<i64>, texto: &str, agora: i64) -> R<i64> {
    c.execute(
        "INSERT INTO notas (pasta_id, titulo, texto, criada_em, alterada_em) VALUES (?1, ?2, ?3, ?4, ?4)",
        params![pasta_id, titulo_de(texto), texto, agora],
    )?;
    let id = c.last_insert_rowid();
    indexar(c, id)?;
    Ok(id)
}

/// Salva o texto. Antes, guarda o estado anterior como versão se a última tiver mais de 10 minutos.
pub fn salvar(c: &Connection, id: i64, texto: &str, agora: i64) -> R<String> {
    let tx = c.unchecked_transaction()?;
    let (antigo, alterada): (String, i64) =
        tx.query_row("SELECT texto, alterada_em FROM notas WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?)))?;
    if antigo == texto {
        return Ok(titulo_de(texto));
    }
    let ultima: Option<i64> =
        tx.query_row("SELECT max(criada_em) FROM notas_versoes WHERE nota_id = ?1", [id], |r| r.get(0))?;
    if !antigo.trim().is_empty() && ultima.is_none_or(|u| agora - u >= INTERVALO_VERSAO) {
        tx.execute(
            "INSERT INTO notas_versoes (nota_id, texto, criada_em) VALUES (?1, ?2, ?3)",
            params![id, antigo, alterada.max(ultima.unwrap_or(0) + 1).min(agora)],
        )?;
        tx.execute(
            "DELETE FROM notas_versoes WHERE nota_id = ?1 AND id NOT IN
             (SELECT id FROM notas_versoes WHERE nota_id = ?1 ORDER BY criada_em DESC, id DESC LIMIT ?2)",
            params![id, MAX_VERSOES],
        )?;
    }
    let titulo = titulo_de(texto);
    tx.execute(
        "UPDATE notas SET titulo = ?2, texto = ?3, alterada_em = ?4 WHERE id = ?1",
        params![id, titulo, texto, agora],
    )?;
    indexar(&tx, id)?;
    tx.commit()?;
    Ok(titulo)
}

pub fn versoes(c: &Connection, id: i64) -> R<Vec<Versao>> {
    let mut q = c.prepare("SELECT id, texto, criada_em FROM notas_versoes WHERE nota_id = ?1 ORDER BY criada_em DESC, id DESC")?;
    let linhas = q.query_map([id], |r| Ok(Versao { id: r.get(0)?, texto: r.get(1)?, criada_em: r.get(2)? }))?;
    linhas.collect()
}

/// Volta para uma versão; o texto atual vira versão (dá para desfazer).
pub fn restaurar_versao(c: &Connection, nota_id: i64, versao_id: i64, agora: i64) -> R<()> {
    let texto: String = c.query_row(
        "SELECT texto FROM notas_versoes WHERE id = ?1 AND nota_id = ?2",
        params![versao_id, nota_id],
        |r| r.get(0),
    )?;
    let atual: String = c.query_row("SELECT texto FROM notas WHERE id = ?1", [nota_id], |r| r.get(0))?;
    c.execute(
        "INSERT INTO notas_versoes (nota_id, texto, criada_em) VALUES (?1, ?2, ?3)",
        params![nota_id, atual, agora],
    )?;
    c.execute("UPDATE notas SET alterada_em = ?2 WHERE id = ?1", params![nota_id, agora])?;
    salvar(c, nota_id, &texto, agora).map(|_| ())
}

pub fn fixar(c: &Connection, id: i64, fixada: bool) -> R<()> {
    c.execute("UPDATE notas SET fixada = ?2 WHERE id = ?1", params![id, fixada])?;
    Ok(())
}

pub fn mover(c: &Connection, id: i64, pasta_id: Option<i64>) -> R<()> {
    c.execute("UPDATE notas SET pasta_id = ?2 WHERE id = ?1", params![id, pasta_id])?;
    Ok(())
}

pub fn apagar(c: &Connection, id: i64, agora: i64) -> R<()> {
    c.execute("UPDATE notas SET apagada_em = ?2 WHERE id = ?1", params![id, agora])?;
    c.execute("DELETE FROM recentes WHERE app = ?1 AND item_id = ?2", params![APP, id])?;
    indexar(c, id)
}

pub fn restaurar(c: &Connection, id: i64) -> R<()> {
    c.execute("UPDATE notas SET apagada_em = NULL WHERE id = ?1", [id])?;
    indexar(c, id)
}

pub fn apagar_para_sempre(c: &Connection, id: i64) -> R<()> {
    c.execute("DELETE FROM notas WHERE id = ?1 AND apagada_em IS NOT NULL", [id])?;
    Ok(())
}

pub fn esvaziar_lixeira(c: &Connection) -> R<usize> {
    c.execute("DELETE FROM notas WHERE apagada_em IS NOT NULL", [])
}

/// Apaga de vez o que está na lixeira há mais de 30 dias.
pub fn limpar_lixeira(c: &Connection, agora: i64) -> R<usize> {
    c.execute("DELETE FROM notas WHERE apagada_em < ?1", [agora - DIAS_LIXEIRA * DIA])
}

// ---------- etiquetas ----------

pub fn definir_etiquetas(c: &Connection, nota_id: i64, nomes: &[String]) -> R<()> {
    let tx = c.unchecked_transaction()?;
    tx.execute("DELETE FROM notas_etiquetas WHERE nota_id = ?1", [nota_id])?;
    let unicos: BTreeSet<String> = nomes.iter().map(|n| n.trim().trim_start_matches('#').trim().to_string()).filter(|n| !n.is_empty()).collect();
    for nome in unicos {
        tx.execute("INSERT OR IGNORE INTO etiquetas (nome) VALUES (?1)", [&nome])?;
        tx.execute(
            "INSERT INTO notas_etiquetas (nota_id, etiqueta_id) SELECT ?1, id FROM etiquetas WHERE nome = ?2",
            params![nota_id, nome],
        )?;
    }
    tx.execute(
        "DELETE FROM etiquetas WHERE id NOT IN (SELECT etiqueta_id FROM notas_etiquetas)
         AND id NOT IN (SELECT etiqueta_id FROM tarefas_etiquetas)",
        [],
    )?;
    tx.commit()
}

pub fn listar_etiquetas(c: &Connection) -> R<Vec<Etiqueta>> {
    let mut q = c.prepare(
        "SELECT e.nome, count(n.id) FROM etiquetas e
         JOIN notas_etiquetas ne ON ne.etiqueta_id = e.id
         JOIN notas n ON n.id = ne.nota_id AND n.apagada_em IS NULL
         GROUP BY e.id ORDER BY e.nome COLLATE NOCASE",
    )?;
    let linhas = q.query_map([], |r| Ok(Etiqueta { nome: r.get(0)?, notas: r.get(1)? }))?;
    linhas.collect()
}

// ---------- anexos ----------

fn extensao_segura(ext: &str) -> Option<String> {
    let e = ext.trim_start_matches('.').to_ascii_lowercase();
    IMAGENS.contains(&e.as_str()).then_some(e)
}

/// Salva a imagem em `anexos/<sha256>.<ext>` e devolve esse caminho relativo.
pub fn salvar_anexo(home: &Path, bytes: &[u8], ext: &str) -> std::io::Result<String> {
    let ext = extensao_segura(ext)
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "esse tipo de arquivo não é uma imagem"))?;
    let nome = format!("{:x}.{ext}", Sha256::digest(bytes));
    let pasta = home.join("anexos");
    std::fs::create_dir_all(&pasta)?;
    let destino = pasta.join(&nome);
    if !destino.exists() {
        std::fs::write(&destino, bytes)?;
    }
    Ok(format!("anexos/{nome}"))
}

/// Anexos (`anexos/<hash>.<ext>`) citados no texto.
fn anexos_citados(texto: &str) -> Vec<String> {
    let mut achados = vec![];
    let mut resto = texto;
    while let Some(i) = resto.find("anexos/") {
        let depois = &resto[i + 7..];
        let fim = depois.find(|c: char| !(c.is_ascii_alphanumeric() || c == '.')).unwrap_or(depois.len());
        let nome = depois[..fim].trim_end_matches('.');
        if let Some((hash, ext)) = nome.split_once('.') {
            if hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) && extensao_segura(ext).is_some() {
                achados.push(nome.to_string());
            }
        }
        resto = &depois[fim..];
    }
    achados
}

// ---------- exportar / importar ----------

/// Nome de arquivo válido nos 3 sistemas a partir do título.
pub fn nome_de_arquivo(titulo: &str) -> String {
    let limpo: String = titulo
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { '-' } else { c })
        .collect();
    let limpo = cortar(limpo.trim().trim_matches('.').trim(), 80).trim_end_matches('…').to_string();
    if limpo.is_empty() { "Sem título".into() } else { limpo }
}

fn livre(pasta: &Path, base: &str, ext: &str) -> PathBuf {
    let mut p = pasta.join(format!("{base}{ext}"));
    let mut n = 2;
    while p.exists() {
        p = pasta.join(format!("{base} ({n}){ext}"));
        n += 1;
    }
    p
}

fn copiar_anexos(home: &Path, texto: &str, raiz: &Path) -> std::io::Result<()> {
    for nome in anexos_citados(texto) {
        let origem = home.join("anexos").join(&nome);
        if origem.exists() {
            std::fs::create_dir_all(raiz.join("anexos"))?;
            let destino = raiz.join("anexos").join(&nome);
            if !destino.exists() {
                std::fs::copy(&origem, destino)?;
            }
        }
    }
    Ok(())
}

pub fn exportar_nota(c: &Connection, home: &Path, id: i64, arquivo: &Path) -> Result<(), String> {
    let nota = ler(c, id).map_err(|e| e.to_string())?.ok_or("essa nota não existe mais")?;
    std::fs::write(arquivo, &nota.texto).map_err(|e| e.to_string())?;
    copiar_anexos(home, &nota.texto, arquivo.parent().unwrap_or(Path::new("."))).map_err(|e| e.to_string())
}

/// Exporta a pasta (com subpastas) para `destino/<nome da pasta>/`. Devolve quantas notas saíram.
pub fn exportar_pasta(c: &Connection, home: &Path, pasta_id: i64, destino: &Path) -> Result<usize, String> {
    let pastas = listar_pastas(c).map_err(|e| e.to_string())?;
    let raiz_pasta = pastas.iter().find(|p| p.id == pasta_id).ok_or("essa pasta não existe mais")?;
    let raiz = livre(destino, &nome_de_arquivo(&raiz_pasta.nome), "");
    let mut total = 0;
    let mut fila = vec![(pasta_id, raiz.clone(), 0usize)];
    while let Some((id, dir, nivel)) = fila.pop() {
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let notas = listar(c, &Filtro::Pasta { id }, None).map_err(|e| e.to_string())?;
        for r in notas.iter().filter(|n| n.pasta_id == Some(id)) {
            let nota = ler(c, r.id).map_err(|e| e.to_string())?.ok_or("nota sumiu durante a exportação")?;
            let texto = nota.texto.replace("](anexos/", &format!("]({}anexos/", "../".repeat(nivel)));
            std::fs::write(livre(&dir, &nome_de_arquivo(&nota.titulo), ".md"), texto).map_err(|e| e.to_string())?;
            copiar_anexos(home, &nota.texto, &raiz).map_err(|e| e.to_string())?;
            total += 1;
        }
        for sub in pastas.iter().filter(|p| p.pai_id == Some(id)) {
            fila.push((sub.id, livre(&dir, &nome_de_arquivo(&sub.nome), ""), nivel + 1));
        }
    }
    Ok(total)
}

/// Troca imagens locais citadas no .md por cópias em `anexos/`.
fn trazer_imagens(home: &Path, texto: &str, pasta_md: &Path) -> String {
    let mut saida = String::with_capacity(texto.len());
    let mut resto = texto;
    while let Some(i) = resto.find("](") {
        saida.push_str(&resto[..i + 2]);
        let depois = &resto[i + 2..];
        let Some(fim) = depois.find(')') else {
            resto = depois;
            break;
        };
        let alvo = &depois[..fim];
        let caminho = alvo.trim().trim_matches(|c| c == '<' || c == '>');
        let ext = Path::new(caminho).extension().and_then(|e| e.to_str()).unwrap_or("");
        let local = !caminho.contains("://") && !caminho.starts_with("data:") && extensao_segura(ext).is_some();
        let novo = local
            .then(|| pasta_md.join(caminho.replace("%20", " ")))
            .and_then(|p| std::fs::read(p).ok())
            .and_then(|bytes| salvar_anexo(home, &bytes, ext).ok());
        saida.push_str(novo.as_deref().unwrap_or(alvo));
        resto = &depois[fim..];
    }
    saida.push_str(resto);
    saida
}

pub fn importar(c: &Connection, home: &Path, arquivos: &[PathBuf], pasta_id: Option<i64>, agora: i64) -> Result<Vec<i64>, String> {
    let mut ids = vec![];
    for arq in arquivos {
        let bytes = std::fs::read(arq).map_err(|e| format!("não consegui ler {}: {e}", arq.display()))?;
        let mut texto = String::from_utf8_lossy(&bytes).replace("\r\n", "\n");
        texto = trazer_imagens(home, &texto, arq.parent().unwrap_or(Path::new(".")));
        if titulo_de(&texto).is_empty() {
            let nome = arq.file_stem().and_then(|s| s.to_str()).unwrap_or("Sem título");
            texto = format!("# {nome}\n\n{texto}");
        }
        ids.push(criar(c, pasta_id, &texto, agora).map_err(|e| e.to_string())?);
    }
    Ok(ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }
    const MIN: i64 = 60_000;

    #[test]
    fn titulo_e_trecho_saem_do_texto() {
        let t = "\n# **Reunião** de sexta\n\n- [ ] levar `orçamento`\n> citação\n![](anexos/x.png)\n";
        assert_eq!(titulo_de(t), "Reunião de sexta");
        assert_eq!(trecho_de(t), "levar orçamento citação");
        assert_eq!(titulo_de("   \n\n"), "");
    }

    #[test]
    fn salvar_atualiza_titulo_busca_e_guarda_versoes_espacadas() {
        let c = novo();
        let id = criar(&c, None, "", 0).unwrap();
        salvar(&c, id, "# Primeira", MIN).unwrap();
        assert!(versoes(&c, id).unwrap().is_empty(), "nota vazia não vira versão");
        salvar(&c, id, "# Segunda", 2 * MIN).unwrap();
        salvar(&c, id, "# Terceira", 3 * MIN).unwrap();
        assert_eq!(versoes(&c, id).unwrap().len(), 1, "no máximo uma a cada 10 min");
        salvar(&c, id, "# Quarta", 20 * MIN).unwrap();
        let v = versoes(&c, id).unwrap();
        assert_eq!(v.iter().map(|v| v.texto.as_str()).collect::<Vec<_>>(), ["# Terceira", "# Primeira"]);
        assert_eq!(ler(&c, id).unwrap().unwrap().titulo, "Quarta");
        assert_eq!(listar(&c, &Filtro::Todas, Some("quart")).unwrap().len(), 1);
        assert!(listar(&c, &Filtro::Todas, Some("primeira")).unwrap().is_empty());
    }

    #[test]
    fn guarda_no_maximo_50_versoes() {
        let c = novo();
        let id = criar(&c, None, "# 0", 0).unwrap();
        for i in 1..=60 {
            salvar(&c, id, &format!("# {i}"), i * 11 * MIN).unwrap();
        }
        let v = versoes(&c, id).unwrap();
        assert_eq!(v.len() as i64, MAX_VERSOES);
        assert_eq!(v[0].texto, "# 59");
    }

    #[test]
    fn restaurar_versao_guarda_o_atual() {
        let c = novo();
        let id = criar(&c, None, "# Antes", 0).unwrap();
        salvar(&c, id, "# Depois", 20 * MIN).unwrap();
        let antes = versoes(&c, id).unwrap()[0].id;
        restaurar_versao(&c, id, antes, 21 * MIN).unwrap();
        assert_eq!(ler(&c, id).unwrap().unwrap().texto, "# Antes");
        assert!(versoes(&c, id).unwrap().iter().any(|v| v.texto == "# Depois"));
    }

    #[test]
    fn lista_filtra_por_pasta_com_subpastas_fixadas_e_etiqueta() {
        let c = novo();
        let trabalho = criar_pasta(&c, "Trabalho", None).unwrap();
        let reunioes = criar_pasta(&c, "Reuniões", Some(trabalho)).unwrap();
        let a = criar(&c, Some(trabalho), "# A", 1).unwrap();
        let b = criar(&c, Some(reunioes), "# B", 2).unwrap();
        let x = criar(&c, None, "# X", 3).unwrap();
        fixar(&c, a, true).unwrap();
        definir_etiquetas(&c, b, &["#ideia".into(), " ideia ".into(), "".into(), "urgente".into()]).unwrap();
        let ids = |f: Filtro| listar(&c, &f, None).unwrap().iter().map(|r| r.id).collect::<Vec<_>>();
        assert_eq!(ids(Filtro::Todas), [a, x, b], "fixadas primeiro, depois as mais novas");
        assert_eq!(ids(Filtro::Pasta { id: trabalho }), [a, b]);
        assert_eq!(ids(Filtro::Pasta { id: reunioes }), [b]);
        assert_eq!(ids(Filtro::Fixadas), [a]);
        assert_eq!(ids(Filtro::Etiqueta { nome: "ideia".into() }), [b]);
        assert_eq!(ler(&c, b).unwrap().unwrap().etiquetas, ["ideia", "urgente"]);
        definir_etiquetas(&c, b, &["ideia".into()]).unwrap();
        assert_eq!(listar_etiquetas(&c).unwrap(), [Etiqueta { nome: "ideia".into(), notas: 1 }], "etiqueta sem nota some");
    }

    #[test]
    fn lixeira_tira_da_busca_e_volta() {
        let c = novo();
        let id = criar(&c, None, "# Mercado\nleite", 0).unwrap();
        crate::launcher::marcar_recente(&c, APP, id, 1).unwrap();
        apagar(&c, id, 10).unwrap();
        assert!(crate::launcher::buscar(&c, "leite", 10).unwrap().is_empty());
        assert!(listar(&c, &Filtro::Todas, None).unwrap().is_empty());
        assert_eq!(listar(&c, &Filtro::Lixeira, Some("leit")).unwrap().len(), 1);
        assert!(crate::launcher::recentes(&c).unwrap().is_empty());
        restaurar(&c, id).unwrap();
        assert_eq!(crate::launcher::buscar(&c, "leite", 10).unwrap().len(), 1);
    }

    #[test]
    fn lixeira_limpa_depois_de_30_dias_e_apagar_de_vez_so_na_lixeira() {
        let c = novo();
        let velha = criar(&c, None, "# Velha", 0).unwrap();
        let nova = criar(&c, None, "# Nova", 0).unwrap();
        let viva = criar(&c, None, "# Viva", 0).unwrap();
        apagar(&c, velha, 0).unwrap();
        apagar(&c, nova, 29 * DIA).unwrap();
        assert_eq!(limpar_lixeira(&c, 31 * DIA).unwrap(), 1);
        apagar_para_sempre(&c, viva).unwrap();
        assert!(ler(&c, viva).unwrap().is_some(), "fora da lixeira não apaga de vez");
        assert_eq!(esvaziar_lixeira(&c).unwrap(), 1);
    }

    #[test]
    fn apagar_pasta_manda_as_notas_para_a_lixeira() {
        let c = novo();
        let p = criar_pasta(&c, "P", None).unwrap();
        let s = criar_pasta(&c, "S", Some(p)).unwrap();
        let n = criar(&c, Some(s), "# Dentro\nabc", 0).unwrap();
        apagar_pasta(&c, p, 5).unwrap();
        assert!(listar_pastas(&c).unwrap().is_empty());
        let nota = ler(&c, n).unwrap().unwrap();
        assert_eq!((nota.apagada_em, nota.pasta_id), (Some(5), None));
        assert!(crate::launcher::buscar(&c, "abc", 10).unwrap().is_empty());
    }

    #[test]
    fn anexo_salva_por_hash_e_recusa_o_que_nao_e_imagem() {
        let dir = tempfile::tempdir().unwrap();
        let a = salvar_anexo(dir.path(), b"png", "PNG").unwrap();
        let b = salvar_anexo(dir.path(), b"png", "png").unwrap();
        assert_eq!(a, b);
        assert!(a.starts_with("anexos/") && a.ends_with(".png"));
        assert!(dir.path().join(&a).exists());
        assert!(salvar_anexo(dir.path(), b"x", "exe").is_err());
    }

    #[test]
    fn nome_de_arquivo_vale_em_todo_sistema() {
        assert_eq!(nome_de_arquivo("a/b: c?"), "a-b- c-");
        assert_eq!(nome_de_arquivo(" .. "), "Sem título");
    }

    #[test]
    fn exporta_pasta_com_imagens_e_importa_de_volta() {
        let home = tempfile::tempdir().unwrap();
        let saida = tempfile::tempdir().unwrap();
        let c = novo();
        let img = salvar_anexo(home.path(), b"imagem", "png").unwrap();
        let p = criar_pasta(&c, "Viagem", None).unwrap();
        let s = criar_pasta(&c, "Fotos", Some(p)).unwrap();
        criar(&c, Some(p), "# Roteiro\nir à praia", 0).unwrap();
        criar(&c, Some(s), &format!("# Praia\n![foto]({img})"), 0).unwrap();
        assert_eq!(exportar_pasta(&c, home.path(), p, saida.path()).unwrap(), 2);
        let raiz = saida.path().join("Viagem");
        assert!(raiz.join("Roteiro.md").exists());
        let praia = std::fs::read_to_string(raiz.join("Fotos").join("Praia.md")).unwrap();
        assert!(praia.contains("](../anexos/"), "{praia}");
        assert!(raiz.join(&img).exists());

        let home2 = tempfile::tempdir().unwrap();
        let c2 = novo();
        let ids = importar(&c2, home2.path(), &[raiz.join("Fotos").join("Praia.md")], None, 9).unwrap();
        let nota = ler(&c2, ids[0]).unwrap().unwrap();
        assert!(nota.texto.contains(&format!("]({img})")), "{}", nota.texto);
        assert!(home2.path().join(&img).exists());
    }

    #[test]
    fn importar_sem_titulo_usa_o_nome_do_arquivo() {
        let dir = tempfile::tempdir().unwrap();
        let arq = dir.path().join("lista de compras.md");
        std::fs::write(&arq, "\n\n").unwrap();
        let c = novo();
        let ids = importar(&c, dir.path(), &[arq], None, 0).unwrap();
        assert_eq!(ler(&c, ids[0]).unwrap().unwrap().titulo, "lista de compras");
    }
}