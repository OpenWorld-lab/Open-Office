//! Launcher: recentes, busca global e configurações (specs/006).
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;

/// Quantos itens a lista de recentes guarda.
pub const LIMITE_RECENTES: i64 = 10;

#[derive(Serialize, Debug, PartialEq)]
pub struct Recente {
    pub app: String,
    pub item_id: i64,
    pub titulo: String,
    pub aberto_em: i64,
    /// Para apps de arquivo (open-word): o caminho do arquivo.
    pub caminho: Option<String>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Achado {
    pub app: String,
    pub item_id: i64,
    pub titulo: String,
    /// Trecho do texto; os termos achados vêm entre \u{2} e \u{3}.
    pub trecho: String,
}

/// Registra que um item foi aberto agora e mantém só os últimos.
pub fn marcar_recente(c: &Connection, app: &str, item_id: i64, agora: i64) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO recentes (app, item_id, aberto_em) VALUES (?1, ?2, ?3)
         ON CONFLICT(app, item_id) DO UPDATE SET aberto_em = excluded.aberto_em",
        params![app, item_id, agora],
    )?;
    c.execute(
        "DELETE FROM recentes WHERE rowid NOT IN
         (SELECT rowid FROM recentes ORDER BY aberto_em DESC LIMIT ?1)",
        [LIMITE_RECENTES],
    )?;
    Ok(())
}

/// Recentes com o título atual; itens apagados ou na lixeira ficam de fora.
pub fn recentes(c: &Connection) -> rusqlite::Result<Vec<Recente>> {
    let mut q = c.prepare(
        "SELECT r.app, r.item_id, COALESCE(n.titulo, l.nome), r.aberto_em, NULL
         FROM recentes r
         LEFT JOIN notas n ON r.app = 'open-notes' AND n.id = r.item_id AND n.apagada_em IS NULL
         LEFT JOIN listas l ON r.app = 'open-tasks' AND l.id = r.item_id
         WHERE COALESCE(n.id, l.id) IS NOT NULL
         UNION ALL
         SELECT app, 0, titulo, aberto_em, caminho FROM arquivos_recentes
         ORDER BY 4 DESC LIMIT ?1",
    )?;
    let linhas = q.query_map([LIMITE_RECENTES], |r| {
        Ok(Recente { app: r.get(0)?, item_id: r.get(1)?, titulo: r.get(2)?, aberto_em: r.get(3)?, caminho: r.get(4)? })
    })?;
    linhas.collect()
}

/// Transforma o que a pessoa digitou numa consulta FTS5 segura:
/// cada palavra vira um prefixo entre aspas, e todas precisam aparecer.
pub fn consulta_fts(texto: &str) -> Option<String> {
    let termos: Vec<String> = texto
        .split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| format!("\"{t}\"*"))
        .collect();
    if termos.is_empty() {
        None
    } else {
        Some(termos.join(" "))
    }
}

pub fn buscar(c: &Connection, texto: &str, limite: i64) -> rusqlite::Result<Vec<Achado>> {
    let Some(consulta) = consulta_fts(texto) else { return Ok(vec![]) };
    let mut q = c.prepare(
        "SELECT app, item_id, titulo, snippet(busca, 3, char(2), char(3), '…', 12)
         FROM busca WHERE busca MATCH ?1 ORDER BY rank LIMIT ?2",
    )?;
    let linhas = q.query_map(params![consulta, limite], |r| {
        Ok(Achado { app: r.get(0)?, item_id: r.get(1)?, titulo: r.get(2)?, trecho: r.get(3)? })
    })?;
    linhas.collect()
}

pub fn config_ler(c: &Connection, chave: &str) -> rusqlite::Result<Option<String>> {
    c.query_row("SELECT valor FROM configuracoes WHERE chave = ?1", [chave], |r| r.get(0))
        .optional()
}

pub fn config_gravar(c: &Connection, chave: &str, valor: &str) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO configuracoes (chave, valor) VALUES (?1, ?2)
         ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
        [chave, valor],
    )?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }

    fn nota(c: &Connection, id: i64, titulo: &str) {
        c.execute(
            "INSERT INTO notas (id, titulo, criada_em, alterada_em) VALUES (?1, ?2, 0, 0)",
            params![id, titulo],
        )
        .unwrap();
    }

    #[test]
    fn recentes_vem_do_mais_novo_e_atualizam_a_hora() {
        let c = novo();
        nota(&c, 1, "Mercado");
        nota(&c, 2, "Viagem");
        c.execute("INSERT INTO listas (id, nome) VALUES (7, 'Casa')", []).unwrap();
        marcar_recente(&c, "open-notes", 1, 100).unwrap();
        marcar_recente(&c, "open-tasks", 7, 200).unwrap();
        marcar_recente(&c, "open-notes", 2, 300).unwrap();
        marcar_recente(&c, "open-notes", 1, 400).unwrap();
        let r = recentes(&c).unwrap();
        let titulos: Vec<_> = r.iter().map(|x| x.titulo.as_str()).collect();
        assert_eq!(titulos, ["Mercado", "Viagem", "Casa"]);
        assert_eq!(r[0].aberto_em, 400);
    }

    #[test]
    fn recentes_guarda_so_os_ultimos() {
        let c = novo();
        for i in 1..=15 {
            nota(&c, i, &format!("Nota {i}"));
            marcar_recente(&c, "open-notes", i, i).unwrap();
        }
        let n: i64 = c.query_row("SELECT count(*) FROM recentes", [], |r| r.get(0)).unwrap();
        assert_eq!(n, LIMITE_RECENTES);
        assert_eq!(recentes(&c).unwrap()[0].titulo, "Nota 15");
    }

    #[test]
    fn recentes_ignora_nota_na_lixeira_ou_apagada() {
        let c = novo();
        nota(&c, 1, "Lixo");
        nota(&c, 2, "Fica");
        marcar_recente(&c, "open-notes", 1, 1).unwrap();
        marcar_recente(&c, "open-notes", 2, 2).unwrap();
        marcar_recente(&c, "open-notes", 99, 3).unwrap();
        c.execute("UPDATE notas SET apagada_em = 5 WHERE id = 1", []).unwrap();
        let r = recentes(&c).unwrap();
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].titulo, "Fica");
    }

    #[test]
    fn consulta_fts_escapa_o_que_foi_digitado() {
        assert_eq!(consulta_fts("reunião sexta").as_deref(), Some("\"reunião\"* \"sexta\"*"));
        assert_eq!(consulta_fts("e-mail \"OR\" *").as_deref(), Some("\"e\"* \"mail\"* \"OR\"*"));
        assert_eq!(consulta_fts("  -- ** "), None);
    }

    #[test]
    fn busca_por_prefixo_sem_acento_e_com_destaque() {
        let c = novo();
        c.execute(
            "INSERT INTO busca (app, item_id, titulo, texto) VALUES
             ('open-notes', 1, 'Reunião de sexta', 'Levar o orçamento impresso'),
             ('open-tasks', 4, 'Pagar luz', 'conta de energia')",
            [],
        )
        .unwrap();
        let a = buscar(&c, "orcam", 20).unwrap();
        assert_eq!(a.len(), 1);
        assert_eq!((a[0].app.as_str(), a[0].item_id), ("open-notes", 1));
        assert!(a[0].trecho.contains("\u{2}orçamento\u{3}"), "{}", a[0].trecho);
        assert!(buscar(&c, "luz energia", 20).unwrap().len() == 1);
        assert!(buscar(&c, "luz sexta", 20).unwrap().is_empty());
        assert!(buscar(&c, "\"", 20).unwrap().is_empty());
    }

    #[test]
    fn configuracoes_gravam_e_sobrescrevem() {
        let c = novo();
        assert_eq!(config_ler(&c, "tema").unwrap(), None);
        config_gravar(&c, "tema", "claro").unwrap();
        config_gravar(&c, "tema", "escuro").unwrap();
        assert_eq!(config_ler(&c, "tema").unwrap().as_deref(), Some("escuro"));
    }
}