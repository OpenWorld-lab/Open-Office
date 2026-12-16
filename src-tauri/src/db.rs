//! Banco SQLite e migrations (specs/005, database/sqlite/).
use rusqlite::Connection;
use std::path::Path;

/// Cada migration roda uma vez, em ordem. O número aplicado fica em `user_version`.
pub const MIGRATIONS: &[&str] = &[
    include_str!("../../database/sqlite/001-inicial.sql"),
    include_str!("../../database/sqlite/002-configuracoes.sql"),
    include_str!("../../database/sqlite/003-tarefas.sql"),
    include_str!("../../database/sqlite/004-calendario.sql"),
    include_str!("../../database/sqlite/005-arquivos.sql"),
    include_str!("../../database/sqlite/006-mail.sql"),
];

pub fn abrir(caminho: &Path) -> rusqlite::Result<Connection> {
    if let Some(pai) = caminho.parent() {
        let _ = std::fs::create_dir_all(pai);
    }
    let mut c = Connection::open(caminho)?;
    preparar(&mut c)?;
    Ok(c)
}

pub fn preparar(c: &mut Connection) -> rusqlite::Result<()> {
    c.pragma_update(None, "journal_mode", "WAL")?;
    c.pragma_update(None, "foreign_keys", "ON")?;
    migrar(c)
}

pub fn versao(c: &Connection) -> rusqlite::Result<u32> {
    c.pragma_query_value(None, "user_version", |r| r.get(0))
}

pub fn migrar(c: &mut Connection) -> rusqlite::Result<()> {
    let atual = versao(c)? as usize;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(atual) {
        let tx = c.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (i + 1) as u32)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        preparar(&mut c).unwrap();
        c
    }

    #[test]
    fn migra_ate_a_ultima_versao() {
        let c = novo();
        assert_eq!(versao(&c).unwrap() as usize, MIGRATIONS.len());
        for t in ["pastas", "notas", "notas_versoes", "listas", "colunas", "tarefas", "recentes", "busca", "configuracoes", "agendas", "eventos", "eventos_avisos"] {
            let n: i64 = c
                .query_row("SELECT count(*) FROM sqlite_master WHERE name = ?1", [t], |r| r.get(0))
                .unwrap();
            assert_eq!(n, 1, "falta a tabela {t}");
        }
    }

    #[test]
    fn migrar_de_novo_nao_muda_nada() {
        let mut c = novo();
        migrar(&mut c).unwrap();
        assert_eq!(versao(&c).unwrap() as usize, MIGRATIONS.len());
    }

    #[test]
    fn busca_ignora_acentos() {
        let c = novo();
        c.execute("INSERT INTO busca (app, item_id, titulo, texto) VALUES ('open-notes', 1, 'Reunião', 'ação')", [])
            .unwrap();
        let n: i64 = c
            .query_row("SELECT count(*) FROM busca WHERE busca MATCH 'reuniao'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn apagar_lista_apaga_as_tarefas() {
        let c = novo();
        c.execute("INSERT INTO listas (id, nome) VALUES (1, 'Casa')", []).unwrap();
        c.execute(
            "INSERT INTO tarefas (lista_id, titulo, criada_em, alterada_em) VALUES (1, 'Lavar', 0, 0)",
            [],
        )
        .unwrap();
        c.execute("DELETE FROM listas WHERE id = 1", []).unwrap();
        let n: i64 = c.query_row("SELECT count(*) FROM tarefas", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn abre_arquivo_em_pasta_nova() {
        let dir = tempfile::tempdir().unwrap();
        let p = dir.path().join("sub").join("open-office.db");
        let c = abrir(&p).unwrap();
        assert!(p.exists());
        assert_eq!(versao(&c).unwrap() as usize, MIGRATIONS.len());
    }
}