//! Backup diário e manual, e restauração (specs/005).
use chrono::NaiveDate;
use rusqlite::{backup::Backup, Connection, DatabaseName, OpenFlags};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Quantos backups automáticos ficam guardados.
pub const GUARDAR: usize = 7;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Copia {
    pub arquivo: String,
    /// AAAA-MM-DD do backup automático.
    pub dia: String,
    pub tamanho: u64,
}

pub fn pasta(home: &Path) -> PathBuf {
    home.join("backups")
}

/// Copia o banco aberto para `destino` com a API de backup do SQLite (seguro com o app rodando).
pub fn fazer(c: &Connection, destino: &Path) -> Result<(), String> {
    if let Some(pai) = destino.parent() {
        std::fs::create_dir_all(pai).map_err(|e| e.to_string())?;
    }
    let temp = destino.with_extension("parcial");
    let _ = std::fs::remove_file(&temp);
    {
        let mut dst = Connection::open(&temp).map_err(|e| e.to_string())?;
        let b = Backup::new(c, &mut dst).map_err(|e| e.to_string())?;
        b.run_to_completion(256, Duration::from_millis(5), None).map_err(|e| e.to_string())?;
    }
    std::fs::rename(&temp, destino).map_err(|e| format!("não consegui salvar o backup: {e}"))
}

fn e_diario(nome: &str) -> bool {
    nome.strip_suffix(".db").is_some_and(|d| NaiveDate::parse_from_str(d, "%Y-%m-%d").is_ok())
}

/// Backups automáticos, do mais novo para o mais velho.
pub fn listar(home: &Path) -> Vec<Copia> {
    let mut v: Vec<Copia> = std::fs::read_dir(pasta(home))
        .map(|it| {
            it.flatten()
                .filter_map(|e| {
                    let nome = e.file_name().to_string_lossy().to_string();
                    e_diario(&nome).then(|| Copia {
                        arquivo: e.path().display().to_string(),
                        dia: nome.trim_end_matches(".db").to_string(),
                        tamanho: e.metadata().map(|m| m.len()).unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b.dia.cmp(&a.dia));
    v
}

/// Na primeira vez do dia, salva `backups/AAAA-MM-DD.db` e apaga os mais velhos que os 7 últimos.
pub fn diario(c: &Connection, home: &Path, hoje: NaiveDate) -> Result<Option<PathBuf>, String> {
    let destino = pasta(home).join(format!("{}.db", hoje.format("%Y-%m-%d")));
    if destino.exists() {
        return Ok(None);
    }
    fazer(c, &destino)?;
    for velho in listar(home).into_iter().skip(GUARDAR) {
        let _ = std::fs::remove_file(velho.arquivo);
    }
    Ok(Some(destino))
}

/// Confere se o arquivo é um banco do Open Office que esta versão sabe abrir.
pub fn validar(origem: &Path) -> Result<u32, String> {
    let ruim = "esse arquivo não é um backup do Open Office";
    let c = Connection::open_with_flags(origem, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_| ruim.to_string())?;
    let versao: u32 = c.pragma_query_value(None, "user_version", |r| r.get(0)).map_err(|_| ruim.to_string())?;
    let tem: i64 = c
        .query_row("SELECT count(*) FROM sqlite_master WHERE name IN ('notas', 'tarefas', 'listas')", [], |r| r.get(0))
        .map_err(|_| ruim.to_string())?;
    if tem < 3 || versao == 0 {
        return Err(ruim.into());
    }
    if versao as usize > crate::db::MIGRATIONS.len() {
        return Err("esse backup veio de uma versão mais nova do Open Office; atualize o app antes de restaurar".into());
    }
    Ok(versao)
}

/// Troca os dados pelos do backup. Antes, guarda o estado atual em `backups/antes-de-restaurar-….db`.
pub fn restaurar(c: &mut Connection, home: &Path, origem: &Path, carimbo: &str) -> Result<PathBuf, String> {
    validar(origem)?;
    let seguranca = pasta(home).join(format!("antes-de-restaurar-{carimbo}.db"));
    fazer(c, &seguranca)?;
    c.restore(DatabaseName::Main, origem, None::<fn(rusqlite::backup::Progress)>).map_err(|e| e.to_string())?;
    crate::db::migrar(c).map_err(|e| e.to_string())?;
    Ok(seguranca)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn banco(dir: &Path) -> Connection {
        crate::db::abrir(&dir.join("open-office.db")).unwrap()
    }
    fn dia(d: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2026, 12, d).unwrap()
    }

    #[test]
    fn diario_faz_um_por_dia_e_guarda_os_7_ultimos() {
        let home = tempfile::tempdir().unwrap();
        let c = banco(home.path());
        assert!(diario(&c, home.path(), dia(1)).unwrap().is_some());
        assert!(diario(&c, home.path(), dia(1)).unwrap().is_none(), "só um por dia");
        for d in 2..=10 {
            diario(&c, home.path(), dia(d)).unwrap();
        }
        let dias: Vec<_> = listar(home.path()).into_iter().map(|x| x.dia).collect();
        assert_eq!(dias.len(), GUARDAR);
        assert_eq!(dias.first().unwrap(), "2026-12-10");
        assert_eq!(dias.last().unwrap(), "2026-12-04");
    }

    #[test]
    fn restaurar_volta_os_dados_e_guarda_o_estado_de_antes() {
        let home = tempfile::tempdir().unwrap();
        let mut c = banco(home.path());
        crate::notes::criar(&c, None, "# Antes do backup", 0).unwrap();
        let copia = home.path().join("manual.db");
        fazer(&c, &copia).unwrap();
        crate::notes::criar(&c, None, "# Depois do backup", 1).unwrap();
        let seguranca = restaurar(&mut c, home.path(), &copia, "2026-12-15-1000").unwrap();
        let titulos: Vec<String> = crate::notes::listar(&c, &crate::notes::Filtro::Todas, None).unwrap().into_iter().map(|n| n.titulo).collect();
        assert_eq!(titulos, ["Antes do backup"]);
        assert_eq!(crate::launcher::buscar(&c, "antes", 5).unwrap().len(), 1, "a busca volta junto");
        let antes = Connection::open(&seguranca).unwrap();
        let n: i64 = antes.query_row("SELECT count(*) FROM notas", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 2, "o estado de antes de restaurar ficou guardado");
    }

    #[test]
    fn recusa_arquivo_que_nao_e_backup() {
        let dir = tempfile::tempdir().unwrap();
        let texto = dir.path().join("x.db");
        std::fs::write(&texto, "oi").unwrap();
        assert!(validar(&texto).is_err());
        let outro = dir.path().join("outro.db");
        Connection::open(&outro).unwrap().execute_batch("CREATE TABLE a (x)").unwrap();
        assert!(validar(&outro).is_err());
        let novo = dir.path().join("novo.db");
        let c = banco(dir.path());
        fazer(&c, &novo).unwrap();
        Connection::open(&novo).unwrap().pragma_update(None, "user_version", 99).unwrap();
        assert!(validar(&novo).unwrap_err().contains("mais nova"));
    }
}