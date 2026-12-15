mod db;
mod launcher;
mod notes;
mod paths;

use base64::Engine;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub struct Estado {
    pub banco: Mutex<rusqlite::Connection>,
    pub home: PathBuf,
}

impl Estado {
    fn banco(&self) -> Result<MutexGuard<'_, rusqlite::Connection>, String> {
        self.banco.lock().map_err(|_| "o banco travou; feche e abra o Open Office".to_string())
    }
}

type St<'a> = tauri::State<'a, Estado>;

fn erro(e: rusqlite::Error) -> String {
    e.to_string()
}

fn agora() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

// ---------- launcher ----------

#[derive(Serialize)]
struct Info {
    versao: String,
    pasta_dados: String,
    versao_banco: u32,
}

#[tauri::command]
fn info(app: tauri::AppHandle, estado: St) -> Result<Info, String> {
    let c = estado.banco()?;
    Ok(Info {
        versao: app.package_info().version.to_string(),
        pasta_dados: estado.home.display().to_string(),
        versao_banco: db::versao(&c).map_err(erro)?,
    })
}

#[tauri::command]
fn recentes(estado: St) -> Result<Vec<launcher::Recente>, String> {
    launcher::recentes(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn buscar(estado: St, texto: String) -> Result<Vec<launcher::Achado>, String> {
    launcher::buscar(&*estado.banco()?, &texto, 30).map_err(erro)
}

#[tauri::command]
fn config_ler(estado: St, chave: String) -> Result<Option<String>, String> {
    launcher::config_ler(&*estado.banco()?, &chave).map_err(erro)
}

#[tauri::command]
fn config_gravar(estado: St, chave: String, valor: String) -> Result<(), String> {
    launcher::config_gravar(&*estado.banco()?, &chave, &valor).map_err(erro)
}

/// Abre a janela do app (ou traz para a frente) e, se vier um item, abre nele.
#[tauri::command]
fn abrir_app(app: tauri::AppHandle, id: String, item_id: Option<i64>) -> Result<(), String> {
    let (titulo, icone): (&str, &[u8]) = match id.as_str() {
        "open-notes" => ("Open Notes", include_bytes!("../../brand/icons/open-notes.png")),
        _ => return Err("esse app ainda não está disponível".into()),
    };
    if let Some(janela) = app.get_webview_window(&id) {
        let _ = janela.unminimize();
        let _ = janela.show();
        let _ = janela.set_focus();
        if let Some(item) = item_id {
            janela.emit_to(id.as_str(), "abrir-item", item).map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let url = match item_id {
        Some(item) => format!("index.html?app={id}&item={item}"),
        None => format!("index.html?app={id}"),
    };
    WebviewWindowBuilder::new(&app, &id, WebviewUrl::App(url.into()))
        .title(titulo)
        .icon(tauri::image::Image::from_bytes(icone).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?
        .inner_size(1200.0, 780.0)
        .min_inner_size(900.0, 600.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- open-notes ----------

#[tauri::command]
fn notas_pastas(estado: St) -> Result<Vec<notes::Pasta>, String> {
    notes::listar_pastas(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn notas_criar_pasta(estado: St, nome: String, pai_id: Option<i64>) -> Result<i64, String> {
    notes::criar_pasta(&*estado.banco()?, &nome, pai_id).map_err(erro)
}

#[tauri::command]
fn notas_renomear_pasta(estado: St, id: i64, nome: String) -> Result<(), String> {
    notes::renomear_pasta(&*estado.banco()?, id, &nome).map_err(erro)
}

#[tauri::command]
fn notas_apagar_pasta(estado: St, id: i64) -> Result<(), String> {
    notes::apagar_pasta(&*estado.banco()?, id, agora()).map_err(erro)
}

#[tauri::command]
fn notas_listar(estado: St, filtro: notes::Filtro, busca: Option<String>) -> Result<Vec<notes::Resumo>, String> {
    notes::listar(&*estado.banco()?, &filtro, busca.as_deref()).map_err(erro)
}

/// Lê a nota e marca como recente (se não estiver na lixeira).
#[tauri::command]
fn notas_ler(estado: St, id: i64) -> Result<Option<notes::Nota>, String> {
    let c = estado.banco()?;
    let nota = notes::ler(&c, id).map_err(erro)?;
    if matches!(&nota, Some(n) if n.apagada_em.is_none()) {
        launcher::marcar_recente(&c, notes::APP, id, agora()).map_err(erro)?;
    }
    Ok(nota)
}

#[tauri::command]
fn notas_criar(estado: St, pasta_id: Option<i64>) -> Result<i64, String> {
    notes::criar(&*estado.banco()?, pasta_id, "", agora()).map_err(erro)
}

#[tauri::command]
fn notas_salvar(estado: St, id: i64, texto: String) -> Result<String, String> {
    notes::salvar(&*estado.banco()?, id, &texto, agora()).map_err(erro)
}

#[tauri::command]
fn notas_versoes(estado: St, id: i64) -> Result<Vec<notes::Versao>, String> {
    notes::versoes(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn notas_restaurar_versao(estado: St, id: i64, versao_id: i64) -> Result<(), String> {
    notes::restaurar_versao(&*estado.banco()?, id, versao_id, agora()).map_err(erro)
}

#[tauri::command]
fn notas_fixar(estado: St, id: i64, fixada: bool) -> Result<(), String> {
    notes::fixar(&*estado.banco()?, id, fixada).map_err(erro)
}

#[tauri::command]
fn notas_mover(estado: St, id: i64, pasta_id: Option<i64>) -> Result<(), String> {
    notes::mover(&*estado.banco()?, id, pasta_id).map_err(erro)
}

#[tauri::command]
fn notas_apagar(estado: St, id: i64) -> Result<(), String> {
    notes::apagar(&*estado.banco()?, id, agora()).map_err(erro)
}

#[tauri::command]
fn notas_restaurar(estado: St, id: i64) -> Result<(), String> {
    notes::restaurar(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn notas_apagar_para_sempre(estado: St, id: i64) -> Result<(), String> {
    notes::apagar_para_sempre(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn notas_esvaziar_lixeira(estado: St) -> Result<usize, String> {
    notes::esvaziar_lixeira(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn notas_etiquetas(estado: St) -> Result<Vec<notes::Etiqueta>, String> {
    notes::listar_etiquetas(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn notas_definir_etiquetas(estado: St, id: i64, nomes: Vec<String>) -> Result<(), String> {
    notes::definir_etiquetas(&*estado.banco()?, id, &nomes).map_err(erro)
}

#[tauri::command]
fn notas_salvar_anexo(estado: St, base64: String, ext: String) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "a imagem chegou corrompida".to_string())?;
    notes::salvar_anexo(&estado.home, &bytes, &ext).map_err(|e| e.to_string())
}

#[tauri::command]
fn notas_exportar(estado: St, id: i64, arquivo: PathBuf) -> Result<(), String> {
    notes::exportar_nota(&*estado.banco()?, &estado.home, id, &arquivo)
}

#[tauri::command]
fn notas_exportar_pasta(estado: St, id: i64, destino: PathBuf) -> Result<usize, String> {
    notes::exportar_pasta(&*estado.banco()?, &estado.home, id, &destino)
}

#[tauri::command]
fn notas_importar(estado: St, arquivos: Vec<PathBuf>, pasta_id: Option<i64>) -> Result<Vec<i64>, String> {
    notes::importar(&*estado.banco()?, &estado.home, &arquivos, pasta_id, agora())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let home = paths::home(|| app.path().app_data_dir().ok())
                .ok_or("não achei a pasta de dados")?;
            let banco = db::abrir(&paths::banco(&home))?;
            notes::limpar_lixeira(&banco, agora())?;
            let anexos = home.join("anexos");
            std::fs::create_dir_all(&anexos)?;
            app.asset_protocol_scope().allow_directory(&anexos, false)?;
            app.manage(Estado { banco: Mutex::new(banco), home });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            info,
            recentes,
            buscar,
            config_ler,
            config_gravar,
            abrir_app,
            notas_pastas,
            notas_criar_pasta,
            notas_renomear_pasta,
            notas_apagar_pasta,
            notas_listar,
            notas_ler,
            notas_criar,
            notas_salvar,
            notas_versoes,
            notas_restaurar_versao,
            notas_fixar,
            notas_mover,
            notas_apagar,
            notas_restaurar,
            notas_apagar_para_sempre,
            notas_esvaziar_lixeira,
            notas_etiquetas,
            notas_definir_etiquetas,
            notas_salvar_anexo,
            notas_exportar,
            notas_exportar_pasta,
            notas_importar,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Open Office");
}