mod db;
mod launcher;
mod paths;

use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::Manager;

pub struct Estado {
    pub banco: Mutex<rusqlite::Connection>,
    pub home: PathBuf,
}

impl Estado {
    fn banco(&self) -> Result<MutexGuard<'_, rusqlite::Connection>, String> {
        self.banco.lock().map_err(|_| "o banco travou; feche e abra o Open Office".to_string())
    }
}

fn erro(e: rusqlite::Error) -> String {
    e.to_string()
}

#[derive(Serialize)]
struct Info {
    versao: String,
    pasta_dados: String,
    versao_banco: u32,
}

#[tauri::command]
fn info(app: tauri::AppHandle, estado: tauri::State<Estado>) -> Result<Info, String> {
    let c = estado.banco()?;
    Ok(Info {
        versao: app.package_info().version.to_string(),
        pasta_dados: estado.home.display().to_string(),
        versao_banco: db::versao(&c).map_err(erro)?,
    })
}

#[tauri::command]
fn recentes(estado: tauri::State<Estado>) -> Result<Vec<launcher::Recente>, String> {
    launcher::recentes(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn buscar(estado: tauri::State<Estado>, texto: String) -> Result<Vec<launcher::Achado>, String> {
    launcher::buscar(&*estado.banco()?, &texto, 30).map_err(erro)
}

/// Os apps chamam ao abrir uma nota ou lista.
#[tauri::command]
fn marcar_recente(estado: tauri::State<Estado>, app: String, item_id: i64) -> Result<(), String> {
    let agora = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    launcher::marcar_recente(&*estado.banco()?, &app, item_id, agora).map_err(erro)
}

#[tauri::command]
fn config_ler(estado: tauri::State<Estado>, chave: String) -> Result<Option<String>, String> {
    launcher::config_ler(&*estado.banco()?, &chave).map_err(erro)
}

#[tauri::command]
fn config_gravar(estado: tauri::State<Estado>, chave: String, valor: String) -> Result<(), String> {
    launcher::config_gravar(&*estado.banco()?, &chave, &valor).map_err(erro)
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let home = paths::home(|| app.path().app_data_dir().ok())
                .ok_or("não achei a pasta de dados")?;
            let banco = db::abrir(&paths::banco(&home))?;
            app.manage(Estado { banco: Mutex::new(banco), home });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![info, recentes, marcar_recente, buscar, config_ler, config_gravar])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Open Office");
}