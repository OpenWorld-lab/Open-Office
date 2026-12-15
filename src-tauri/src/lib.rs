mod atualizar;
mod backup;
mod db;
mod launcher;
mod notes;
mod paths;
mod tasks;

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

pub(crate) fn agora() -> i64 {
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

#[derive(Serialize, Clone)]
struct Item {
    tipo: String,
    id: i64,
}

fn mostrar(janela: &tauri::WebviewWindow) {
    let _ = janela.unminimize();
    let _ = janela.show();
    let _ = janela.set_focus();
}

/// Abre a janela do app (ou traz para a frente) e, se vier um item, abre nele.
/// `tipo`: "nota", "lista" ou "tarefa".
fn abrir_janela(app: &tauri::AppHandle, id: &str, item: Option<Item>) -> Result<(), String> {
    let (titulo, icone): (&str, &[u8]) = match id {
        "open-notes" => ("Open Notes", include_bytes!("../../brand/icons/open-notes.png")),
        "open-tasks" => ("Open Tasks", include_bytes!("../../brand/icons/open-tasks.png")),
        _ => return Err("esse app ainda não está disponível".into()),
    };
    if let Some(janela) = app.get_webview_window(id) {
        mostrar(&janela);
        if let Some(item) = item {
            janela.emit_to(id, "abrir-item", item).map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let url = match item {
        Some(i) => format!("index.html?app={id}&tipo={}&item={}", i.tipo, i.id),
        None => format!("index.html?app={id}"),
    };
    WebviewWindowBuilder::new(app, id, WebviewUrl::App(url.into()))
        .title(titulo)
        .icon(tauri::image::Image::from_bytes(icone).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?
        .inner_size(1200.0, 780.0)
        .min_inner_size(900.0, 600.0)
        // Arrastar (tarefas no quadro, imagens nas notas) fica com a página.
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Assíncrono de propósito: criar janela num comando síncrono trava o app no Windows.
#[tauri::command]
async fn abrir_app(app: tauri::AppHandle, id: String, item_id: Option<i64>, tipo: Option<String>) -> Result<(), String> {
    let padrao = if id == "open-notes" { "nota" } else { "lista" };
    let item = item_id.map(|i| Item { tipo: tipo.unwrap_or_else(|| padrao.into()), id: i });
    abrir_janela(&app, &id, item)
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

// ---------- open-tasks ----------

fn mudou(app: &tauri::AppHandle) {
    let _ = app.emit("tarefas-mudaram", ());
}

#[derive(Serialize)]
struct Listas {
    listas: Vec<tasks::Lista>,
    hoje: i64,
    etiquetas: Vec<(String, i64)>,
}

#[tauri::command]
fn tarefas_listas(estado: St) -> Result<Listas, String> {
    let c = estado.banco()?;
    Ok(Listas {
        listas: tasks::listas(&c).map_err(erro)?,
        hoje: tasks::contar_hoje(&c, agora()).map_err(erro)?,
        etiquetas: tasks::etiquetas(&c).map_err(erro)?,
    })
}

#[tauri::command]
fn tarefas_criar_lista(estado: St, nome: String) -> Result<i64, String> {
    tasks::criar_lista(&*estado.banco()?, &nome).map_err(erro)
}

#[tauri::command]
fn tarefas_renomear_lista(estado: St, id: i64, nome: String) -> Result<(), String> {
    tasks::renomear_lista(&*estado.banco()?, id, &nome).map_err(erro)
}

#[tauri::command]
fn tarefas_apagar_lista(estado: St, id: i64) -> Result<(), String> {
    tasks::apagar_lista(&*estado.banco()?, id).map_err(erro)
}

/// Abrir uma lista conta como recente.
#[tauri::command]
fn tarefas_abrir_lista(estado: St, id: i64) -> Result<(), String> {
    launcher::marcar_recente(&*estado.banco()?, tasks::APP, id, agora()).map_err(erro)
}

#[tauri::command]
fn tarefas_colunas(estado: St, lista_id: i64) -> Result<Vec<tasks::Coluna>, String> {
    tasks::colunas(&*estado.banco()?, lista_id).map_err(erro)
}

#[tauri::command]
fn tarefas_criar_coluna(estado: St, lista_id: i64, nome: String) -> Result<i64, String> {
    tasks::criar_coluna(&*estado.banco()?, lista_id, &nome).map_err(erro)
}

#[tauri::command]
fn tarefas_renomear_coluna(estado: St, id: i64, nome: String) -> Result<(), String> {
    tasks::renomear_coluna(&*estado.banco()?, id, &nome).map_err(erro)
}

#[tauri::command]
fn tarefas_apagar_coluna(estado: St, id: i64) -> Result<(), String> {
    tasks::apagar_coluna(&*estado.banco()?, id)
}

#[tauri::command]
fn tarefas_reordenar_colunas(estado: St, ids: Vec<i64>) -> Result<(), String> {
    tasks::reordenar_colunas(&*estado.banco()?, &ids).map_err(erro)
}

#[tauri::command]
fn tarefas_listar(estado: St, filtro: tasks::Filtro) -> Result<Vec<tasks::Tarefa>, String> {
    tasks::tarefas(&*estado.banco()?, &filtro, agora()).map_err(erro)
}

#[tauri::command]
fn tarefas_ler(estado: St, id: i64) -> Result<Option<tasks::Tarefa>, String> {
    tasks::tarefa(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn tarefas_subtarefas(estado: St, id: i64) -> Result<Vec<tasks::Tarefa>, String> {
    tasks::subtarefas(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn tarefas_criar(app: tauri::AppHandle, estado: St, lista_id: i64, pai_id: Option<i64>, titulo: String, prazo: Option<i64>) -> Result<i64, String> {
    let id = tasks::criar(&*estado.banco()?, lista_id, pai_id, &titulo, prazo, agora()).map_err(erro)?;
    mudou(&app);
    Ok(id)
}

#[tauri::command]
fn tarefas_atualizar(app: tauri::AppHandle, estado: St, id: i64, campos: tasks::Campos) -> Result<(), String> {
    tasks::atualizar(&*estado.banco()?, id, &campos, agora())?;
    mudou(&app);
    Ok(())
}

#[tauri::command]
fn tarefas_concluir(app: tauri::AppHandle, estado: St, id: i64, feita: bool) -> Result<tasks::Conclusao, String> {
    let r = tasks::concluir(&*estado.banco()?, id, feita, agora()).map_err(erro)?;
    mudou(&app);
    Ok(r)
}

#[tauri::command]
fn tarefas_reordenar(estado: St, ids: Vec<i64>) -> Result<(), String> {
    tasks::reordenar(&*estado.banco()?, &ids).map_err(erro)
}

#[tauri::command]
fn tarefas_mover_coluna(app: tauri::AppHandle, estado: St, id: i64, coluna_id: i64, ordem: Vec<i64>) -> Result<tasks::Conclusao, String> {
    let r = tasks::mover_para_coluna(&*estado.banco()?, id, coluna_id, &ordem, agora()).map_err(erro)?;
    mudou(&app);
    Ok(r)
}

#[tauri::command]
fn tarefas_mover_lista(estado: St, id: i64, lista_id: i64) -> Result<(), String> {
    tasks::mover_para_lista(&*estado.banco()?, id, lista_id).map_err(erro)
}

#[tauri::command]
fn tarefas_apagar(app: tauri::AppHandle, estado: St, id: i64) -> Result<(), String> {
    tasks::apagar(&*estado.banco()?, id).map_err(erro)?;
    mudou(&app);
    Ok(())
}

#[tauri::command]
fn tarefas_definir_etiquetas(estado: St, id: i64, nomes: Vec<String>) -> Result<(), String> {
    tasks::definir_etiquetas(&*estado.banco()?, id, &nomes).map_err(erro)
}

#[tauri::command]
fn tarefas_exportar(estado: St, lista_id: i64, arquivo: PathBuf) -> Result<(), String> {
    tasks::exportar_lista(&*estado.banco()?, lista_id, &arquivo)
}

#[tauri::command]
fn tarefas_importar(estado: St, arquivo: PathBuf) -> Result<i64, String> {
    tasks::importar_lista(&*estado.banco()?, &arquivo, agora())
}

// ---------- atualização ----------

#[tauri::command]
fn atualizacao_pronta(app: tauri::AppHandle) -> Option<String> {
    atualizar::versao_pronta(&app)
}

// ---------- backup ----------

#[tauri::command]
fn backup_listar(estado: St) -> Vec<backup::Copia> {
    backup::listar(&estado.home)
}

#[tauri::command]
fn backup_fazer(estado: St, destino: PathBuf) -> Result<(), String> {
    backup::fazer(&*estado.banco()?, &destino)
}

/// Troca os dados pelos do arquivo e avisa todas as janelas para recarregar.
#[tauri::command]
fn backup_restaurar(app: tauri::AppHandle, estado: St, origem: PathBuf) -> Result<String, String> {
    let carimbo = chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string();
    let mut c = estado.banco()?;
    let seguranca = backup::restaurar(&mut c, &estado.home, &origem, &carimbo)?;
    drop(c);
    let _ = app.emit("dados-restaurados", ());
    Ok(seguranca.display().to_string())
}

fn backup_do_dia(app: &tauri::AppHandle) {
    if let Some(e) = app.try_state::<Estado>() {
        if let Ok(c) = e.banco() {
            let _ = backup::diario(&c, &e.home, chrono::Local::now().date_naive());
        }
    }
}

// ---------- lembretes ----------

#[tauri::command]
fn lembretes_na_tela(estado: St) -> Result<Vec<tasks::Tarefa>, String> {
    tasks::lembretes_na_tela(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn lembrete_adiar(app: tauri::AppHandle, estado: St, id: i64) -> Result<(), String> {
    tasks::adiar(&*estado.banco()?, id, agora()).map_err(erro)?;
    mudou(&app);
    Ok(())
}

#[tauri::command]
fn lembrete_dispensar(app: tauri::AppHandle, estado: St, id: i64) -> Result<(), String> {
    tasks::dispensar(&*estado.banco()?, id).map_err(erro)?;
    mudou(&app);
    Ok(())
}

/// Mostra a janelinha de lembretes no canto da tela, sempre por cima.
fn janela_lembretes(app: &tauri::AppHandle) {
    if let Some(j) = app.get_webview_window("lembretes") {
        let _ = j.show();
        let _ = j.emit_to("lembretes", "tarefas-mudaram", ());
        return;
    }
    let (l, a) = (380.0, 260.0);
    let mut b = WebviewWindowBuilder::new(app, "lembretes", WebviewUrl::App("index.html?app=lembretes".into()))
        .title("Lembretes")
        .inner_size(l, a)
        .resizable(false)
        .minimizable(false)
        .maximizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false);
    if let Ok(Some(m)) = app.primary_monitor() {
        let esc = m.scale_factor();
        let tam = m.size().to_logical::<f64>(esc);
        b = b.position(tam.width - l - 24.0, tam.height - a - 72.0);
    }
    if let Ok(icone) = tauri::image::Image::from_bytes(include_bytes!("../../brand/icons/open-tasks.png")) {
        b = b.icon(icone).unwrap_or_else(|e| panic!("ícone: {e}"));
    }
    let _ = b.build();
}

/// Olha os lembretes a cada 15 segundos.
fn vigiar_lembretes(app: tauri::AppHandle) {
    use tauri_plugin_notification::NotificationExt;
    std::thread::spawn(move || loop {
        backup_do_dia(&app); // só copia na primeira vez do dia
        let chegando = app
            .try_state::<Estado>()
            .and_then(|e| e.banco().ok().and_then(|c| tasks::lembretes_chegando(&c, agora()).ok()))
            .unwrap_or_default();
        if !chegando.is_empty() {
            for t in &chegando {
                let _ = app.notification().builder().title("Lembrete do Open Tasks").body(&t.titulo).show();
            }
            let a = app.clone();
            let _ = app.run_on_main_thread(move || janela_lembretes(&a));
            mudou(&app);
        }
        std::thread::sleep(std::time::Duration::from_secs(15));
    });
}

// ---------- bandeja ----------

fn bandeja(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "abrir", "Abrir Open Office", true, None::<&str>)?,
            &MenuItem::with_id(app, "open-notes", "Open Notes", true, None::<&str>)?,
            &MenuItem::with_id(app, "open-tasks", "Open Tasks", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "sair", "Sair", true, None::<&str>)?,
        ],
    )?;
    let mut b = TrayIconBuilder::with_id("principal")
        .tooltip("Open Office")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| match ev.id.as_ref() {
            "abrir" => {
                if let Some(j) = app.get_webview_window("main") {
                    mostrar(&j);
                }
            }
            "sair" => app.exit(0),
            id => {
                let _ = abrir_janela(app, id, None);
            }
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                if let Some(j) = tray.app_handle().get_webview_window("main") {
                    mostrar(&j);
                }
            }
        });
    if let Some(icone) = app.default_window_icon() {
        b = b.icon(icone.clone());
    }
    b.build(app)?;
    Ok(())
}
pub fn run() {
    tauri::Builder::default()
        // Abrir de novo só traz a janela principal para a frente.
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(j) = app.get_webview_window("main") {
                mostrar(&j);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .on_window_event(|janela, ev| {
            // Fechar o launcher deixa o app na bandeja (para os lembretes), se a pessoa não desligou.
            if let (tauri::WindowEvent::CloseRequested { api, .. }, "main") = (ev, janela.label()) {
                let manter = janela
                    .try_state::<Estado>()
                    .and_then(|e| e.banco().ok().and_then(|c| launcher::config_ler(&c, "bandeja").ok().flatten()))
                    .is_none_or(|v| v != "nao");
                if manter {
                    api.prevent_close();
                    let _ = janela.hide();
                }
            }
        })
        .setup(|app| {
            let home = paths::home(|| app.path().app_data_dir().ok())
                .ok_or("não achei a pasta de dados")?;
            let banco = db::abrir(&paths::banco(&home))?;
            notes::limpar_lixeira(&banco, agora())?;
            let anexos = home.join("anexos");
            std::fs::create_dir_all(&anexos)?;
            app.asset_protocol_scope().allow_directory(&anexos, false)?;
            app.manage(Estado { banco: Mutex::new(banco), home });
            bandeja(app)?;
            app.manage(atualizar::Pronta::default());
            if atualizar::ligada() {
                app.handle().plugin(atualizar::plugin())?;
                atualizar::conferir(app.handle().clone());
            }
            vigiar_lembretes(app.handle().clone());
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
            tarefas_listas,
            tarefas_criar_lista,
            tarefas_renomear_lista,
            tarefas_apagar_lista,
            tarefas_abrir_lista,
            tarefas_colunas,
            tarefas_criar_coluna,
            tarefas_renomear_coluna,
            tarefas_apagar_coluna,
            tarefas_reordenar_colunas,
            tarefas_listar,
            tarefas_ler,
            tarefas_subtarefas,
            tarefas_criar,
            tarefas_atualizar,
            tarefas_concluir,
            tarefas_reordenar,
            tarefas_mover_coluna,
            tarefas_mover_lista,
            tarefas_apagar,
            tarefas_definir_etiquetas,
            tarefas_exportar,
            tarefas_importar,
            lembretes_na_tela,
            lembrete_adiar,
            lembrete_dispensar,
            backup_listar,
            backup_fazer,
            backup_restaurar,
            atualizacao_pronta,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao abrir o Open Office")
        .run(|app, ev| {
            if let tauri::RunEvent::Exit = ev {
                atualizar::instalar_se_pronta(app);
            }
        });
}