//! Atualização automática (specs/009): confere ao abrir (no máximo a cada 6 h),
//! baixa em segundo plano e instala quando o app fecha.
use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_updater::{Update, UpdaterExt};

/// Chave pública do updater. Vazia = atualização desligada (ainda não há chave de assinatura).
const CHAVE: &str = include_str!("../updater.pub");
const INTERVALO: i64 = 6 * 60 * 60 * 1000;

#[derive(Default)]
pub struct Pronta(pub Mutex<Option<(Update, Vec<u8>)>>);

pub fn ligada() -> bool {
    !CHAVE.trim().is_empty() && std::env::var("OPEN_OFFICE_NO_UPDATE").map_or(true, |v| v != "1")
}

pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R, tauri_plugin_updater::Config> {
    tauri_plugin_updater::Builder::new().pubkey(CHAVE.trim()).build()
}

/// Já passou o intervalo desde a última conferência? (e anota a de agora)
pub fn hora_de_conferir(ultima: Option<i64>, agora: i64) -> bool {
    ultima.is_none_or(|u| agora - u >= INTERVALO || u > agora)
}

pub fn conferir(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        let agora = crate::agora();
        {
            let Some(e) = app.try_state::<crate::Estado>() else { return };
            let Ok(c) = e.banco() else { return };
            let ultima = crate::launcher::config_ler(&c, "atualizacao_conferida").ok().flatten().and_then(|v| v.parse().ok());
            if !hora_de_conferir(ultima, agora) {
                return;
            }
            let _ = crate::launcher::config_gravar(&c, "atualizacao_conferida", &agora.to_string());
        }
        let Ok(updater) = app.updater() else { return };
        let Ok(Some(update)) = updater.check().await else { return };
        let versao = update.version.clone();
        if let Ok(bytes) = update.download(|_, _| {}, || {}).await {
            if let Some(p) = app.try_state::<Pronta>() {
                *p.0.lock().unwrap_or_else(|e| e.into_inner()) = Some((update, bytes));
                let _ = app.emit("atualizacao-pronta", versao);
            }
        }
    });
}

/// Versão já baixada esperando o app fechar.
pub fn versao_pronta(app: &tauri::AppHandle) -> Option<String> {
    let p = app.try_state::<Pronta>()?;
    let g = p.0.lock().ok()?;
    g.as_ref().map(|(u, _)| u.version.clone())
}

/// Chamado quando o app vai fechar: instala o que foi baixado.
pub fn instalar_se_pronta(app: &tauri::AppHandle) {
    if let Some(p) = app.try_state::<Pronta>() {
        if let Some((update, bytes)) = p.0.lock().unwrap_or_else(|e| e.into_inner()).take() {
            let _ = update.install(bytes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn confere_no_maximo_a_cada_6_horas() {
        assert!(hora_de_conferir(None, 0));
        assert!(!hora_de_conferir(Some(1_000), 1_000 + INTERVALO - 1));
        assert!(hora_de_conferir(Some(1_000), 1_000 + INTERVALO));
        assert!(hora_de_conferir(Some(9_999_999), 0), "relógio voltou: confere");
    }
}