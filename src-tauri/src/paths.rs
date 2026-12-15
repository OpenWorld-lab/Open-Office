//! Onde ficam os dados (specs/002 e 010).
use std::path::{Path, PathBuf};

/// `OPEN_OFFICE_HOME` manda quando existe (testes); senão, a pasta de dados do sistema.
pub fn home(sistema: impl FnOnce() -> Option<PathBuf>) -> Option<PathBuf> {
    match std::env::var_os("OPEN_OFFICE_HOME") {
        Some(p) if !p.is_empty() => Some(PathBuf::from(p)),
        _ => sistema(),
    }
}

pub fn banco(home: &Path) -> PathBuf {
    home.join("open-office.db")
}