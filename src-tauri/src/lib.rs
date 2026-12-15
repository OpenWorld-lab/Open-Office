mod db;
mod paths;

use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

pub struct Estado {
    pub banco: Mutex<rusqlite::Connection>,
    pub home: PathBuf,
}

#[derive(Serialize)]
struct Info {
    versao: String,
    pasta_dados: String,
    versao_banco: u32,
}

#[tauri::command]
fn info(app: tauri::AppHandle, estado: tauri::State<Estado>) -> Result<Info, String> {
    let c = estado.banco.lock().map_err(|e| e.to_string())?;
    Ok(Info {
        versao: app.package_info().version.to_string(),
        pasta_dados: estado.home.display().to_string(),
        versao_banco: db::versao(&c).map_err(|e| e.to_string())?,
    })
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
        .invoke_handler(tauri::generate_handler![info])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Open Office");
}