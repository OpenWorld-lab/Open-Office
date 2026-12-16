#![recursion_limit = "256"]
mod atualizar;
mod backup;
mod calc;
mod calendar;
mod db;
mod excel;
mod mail;
mod teams;
mod launcher;
mod notes;
mod paths;
mod tasks;
mod word;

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
    /// Apps de arquivo (open-word): o caminho do arquivo.
    caminho: Option<String>,
}

/// Codifica um texto para ir na URL da janela.
fn na_url(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

/// Nos testes automáticos as janelas abrem fora da tela, sem pegar o foco nem aparecer na barra de tarefas.
fn escondido() -> bool {
    std::env::var_os("OPEN_OFFICE_FORA_DA_TELA").is_some()
}

fn mostrar(janela: &tauri::WebviewWindow) {
    let _ = janela.unminimize();
    let _ = janela.show();
    if !escondido() {
        let _ = janela.set_focus();
    }
}

/// Abre a janela do app (ou traz para a frente) e, se vier um item, abre nele.
/// `tipo`: "nota", "lista" ou "tarefa".
fn abrir_janela(app: &tauri::AppHandle, id: &str, item: Option<Item>) -> Result<(), String> {
    let (titulo, icone): (&str, &[u8]) = match id {
        "open-notes" => ("Open Notes", include_bytes!("../../brand/icons/open-notes.png")),
        "open-tasks" => ("Open Tasks", include_bytes!("../../brand/icons/open-tasks.png")),
        "open-calendar" => ("Open Calendar", include_bytes!("../../brand/icons/open-calendar.png")),
        "open-word" => ("Open Word", include_bytes!("../../brand/icons/open-word.png")),
        "open-mail" => ("Open Mail", include_bytes!("../../brand/icons/open-mail.png")),
        "open-teams" => ("Open Teams", include_bytes!("../../brand/icons/open-teams.png")),
        "open-excel" => ("Open Excel", include_bytes!("../../brand/icons/open-excel.png")),
        "open-slides" => ("Open Slides", include_bytes!("../../brand/icons/open-slides.png")),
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
        Some(i) => format!("index.html?app={id}&tipo={}&item={}{}", i.tipo, i.id, i.caminho.map(|c| format!("&caminho={}", na_url(&c))).unwrap_or_default()),
        None => format!("index.html?app={id}"),
    };
    let b = WebviewWindowBuilder::new(app, id, WebviewUrl::App(url.into()));
    let b = if escondido() { b.position(-32000.0, -32000.0).focused(false).skip_taskbar(true) } else { b };
    b.title(titulo)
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
async fn abrir_app(app: tauri::AppHandle, id: String, item_id: Option<i64>, tipo: Option<String>, caminho: Option<String>) -> Result<(), String> {
    let padrao = match id.as_str() {
        "open-notes" => "nota",
        "open-calendar" => "evento",
        "open-word" | "open-excel" | "open-slides" => "arquivo",
        _ => "lista",
    };
    let item = match (item_id, caminho) {
        (_, Some(c)) => Some(Item { tipo: "arquivo".into(), id: 0, caminho: Some(c) }),
        (Some(i), None) => Some(Item { tipo: tipo.unwrap_or_else(|| padrao.into()), id: i, caminho: None }),
        (None, None) => None,
    };
    abrir_janela(&app, &id, item)
}
// ---------- open-slides ----------

const SLIDES: &str = "open-slides";
const RASCUNHOS_SLIDES: &str = "rascunhos-slides";

#[tauri::command]
fn slides_marcar_recente(estado: St, caminho: String, titulo: String) -> Result<(), String> {
    word::marcar_recente_de(&*estado.banco()?, SLIDES, &caminho, &titulo, agora()).map_err(erro)
}

#[tauri::command]
fn slides_recentes(estado: St) -> Result<Vec<word::Recente>, String> {
    word::recentes_de(&*estado.banco()?, SLIDES).map_err(erro)
}

#[tauri::command]
fn slides_rascunhos(estado: St) -> Vec<word::Rascunho> {
    word::rascunhos(&estado.home, RASCUNHOS_SLIDES)
}

#[tauri::command]
fn slides_guardar_rascunho(estado: St, id: String, json: String) -> Result<(), String> {
    word::guardar_rascunho(&estado.home, RASCUNHOS_SLIDES, &id, &json)
}

#[tauri::command]
fn slides_ler_rascunho(estado: St, id: String) -> Result<String, String> {
    word::ler_rascunho(&estado.home, RASCUNHOS_SLIDES, &id)
}

#[tauri::command]
fn slides_apagar_rascunho(estado: St, id: String) -> Result<(), String> {
    word::apagar_rascunho(&estado.home, RASCUNHOS_SLIDES, &id)
}

/// Abre (ou fecha) a janela da plateia em tela cheia no outro monitor.
/// Devolve false se não há segundo monitor (aí a tela muda não abre).
#[tauri::command]
async fn slides_plateia(app: tauri::AppHandle, abrir: bool) -> Result<bool, String> {
    const ROTULO: &str = "open-slides-plateia";
    if !abrir {
        if let Some(j) = app.get_webview_window(ROTULO) {
            j.destroy().map_err(|e| e.to_string())?;
        }
        return Ok(true);
    }
    if app.get_webview_window(ROTULO).is_some() {
        return Ok(true);
    }
    let atual = app.get_webview_window(SLIDES).and_then(|j| j.current_monitor().ok().flatten());
    let monitores = app.available_monitors().map_err(|e| e.to_string())?;
    let outro = monitores.into_iter().find(|m| atual.as_ref().map(|a| a.position() != m.position()).unwrap_or(false));
    let Some(m) = outro else { return Ok(false) };
    let escala = m.scale_factor();
    let pos = m.position().to_logical::<f64>(escala);
    let tam = m.size().to_logical::<f64>(escala);
    WebviewWindowBuilder::new(&app, ROTULO, WebviewUrl::App("index.html?app=open-slides&plateia=1".into()))
        .title("Open Slides — apresentação")
        .icon(tauri::image::Image::from_bytes(include_bytes!("../../brand/icons/open-slides.png")).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?
        .position(pos.x, pos.y)
        .inner_size(tam.width, tam.height)
        .decorations(false)
        .fullscreen(true)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(true)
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

// ---------- open-teams ----------

fn teams_home(app: &tauri::AppHandle) -> PathBuf {
    app.state::<Estado>().home.clone()
}

#[tauri::command]
async fn teams_estado(app: tauri::AppHandle) -> Result<Option<teams::Eu>, String> {
    let home = teams_home(&app);
    teams::estado(&app, &app.state::<teams::Teams>(), &home).await
}

#[tauri::command]
async fn teams_entrar(app: tauri::AppHandle, servidor: String, usuario: String, senha: String) -> Result<teams::Eu, String> {
    let home = teams_home(&app);
    teams::entrar(&app, &app.state::<teams::Teams>(), &home, &servidor, &usuario, &senha).await
}

#[tauri::command]
async fn teams_sair(app: tauri::AppHandle) -> Result<(), String> {
    let home = teams_home(&app);
    teams::sair(&app.state::<teams::Teams>(), &home).await;
    Ok(())
}

#[tauri::command]
async fn teams_recuperar(app: tauri::AppHandle, chave: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::recuperar(&c, &chave).await
}

#[tauri::command]
async fn teams_salas(app: tauri::AppHandle) -> Result<Vec<teams::Sala>, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    Ok(teams::salas(&c).await)
}

#[tauri::command]
async fn teams_mensagens(app: tauri::AppHandle, sala: String, antes: Option<String>) -> Result<teams::Pagina, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::mensagens(&c, &sala, antes).await
}

#[tauri::command]
async fn teams_enviar(app: tauri::AppHandle, sala: String, texto: String) -> Result<String, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::enviar(&c, &sala, &texto).await
}

#[tauri::command]
async fn teams_enviar_arquivo(app: tauri::AppHandle, sala: String, caminho: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::enviar_arquivo(&c, &sala, std::path::Path::new(&caminho)).await
}

#[tauri::command]
async fn teams_imagem(app: tauri::AppHandle, fonte: String, tipo: Option<String>) -> Result<String, String> {
    use base64::Engine;
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    let b = teams::midia(&c, &fonte).await?;
    let tipo = tipo.filter(|t| t.starts_with("image/")).unwrap_or_else(|| "image/png".into());
    Ok(format!("data:{tipo};base64,{}", base64::engine::general_purpose::STANDARD.encode(b)))
}

#[tauri::command]
async fn teams_salvar_arquivo(app: tauri::AppHandle, fonte: String, caminho: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    let b = teams::midia(&c, &fonte).await?;
    std::fs::write(&caminho, b).map_err(|e| e.to_string())
}

#[tauri::command]
async fn teams_criar_sala(app: tauri::AppHandle, nome: String, topico: String, convidar: Vec<String>) -> Result<String, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::criar_sala(&c, &nome, &topico, &convidar).await
}

#[tauri::command]
async fn teams_conversa(app: tauri::AppHandle, usuario: String) -> Result<String, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::conversa_direta(&c, &usuario).await
}

#[tauri::command]
async fn teams_entrar_em(app: tauri::AppHandle, sala: String) -> Result<String, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::entrar_em(&c, &sala).await
}

#[tauri::command]
async fn teams_sair_da_sala(app: tauri::AppHandle, sala: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::sair_da_sala(&c, &sala).await
}

#[tauri::command]
async fn teams_convidar(app: tauri::AppHandle, sala: String, usuario: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::convidar(&c, &sala, &usuario).await
}

#[tauri::command]
async fn teams_lida(app: tauri::AppHandle, sala: String, evento: String) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::marcar_lida(&c, &sala, &evento).await
}

#[tauri::command]
async fn teams_sinalizar(app: tauri::AppHandle, sala: String, tipo: String, conteudo: serde_json::Value) -> Result<(), String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    teams::sinalizar(&c, &sala, &tipo, conteudo).await
}

#[tauri::command]
async fn teams_turn(app: tauri::AppHandle) -> Result<teams::Turn, String> {
    let c = teams::cliente(&app.state::<teams::Teams>()).await?;
    Ok(teams::turn(&c).await)
}

// ---------- open-mail ----------

/// Roda o que fala com a rede fora da janela, sem travar a tela.
async fn na_rede<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// Agrupa mensagens pela pasta: (nome da pasta, uids, ids).
fn mail_por_pasta(c: &rusqlite::Connection, ids: &[i64]) -> Result<(i64, Vec<(i64, String, Vec<u32>, Vec<i64>)>), String> {
    let mut conta = 0;
    let mut grupos: Vec<(i64, String, Vec<u32>, Vec<i64>)> = vec![];
    for id in ids {
        let (k, p, nome, uid) = mail::local(c, *id)?;
        conta = k;
        match grupos.iter_mut().find(|g| g.0 == p) {
            Some(g) => { g.2.push(uid); g.3.push(*id); }
            None => grupos.push((p, nome, vec![uid], vec![*id])),
        }
    }
    Ok((conta, grupos))
}

fn mail_sessao(e: &Estado, conta: i64) -> Result<(mail::Conta, mail::Sessao), String> {
    let k = mail::conta(&*e.banco()?, conta)?;
    let senha = mail::ler_senha(&e.home, conta)?;
    let s = mail::conectar(&k, &senha)?;
    Ok((k, s))
}

#[tauri::command]
fn mail_contas(estado: St) -> Result<Vec<mail::Conta>, String> {
    mail::contas(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn mail_sugerir(email: String) -> mail::Conta {
    mail::sugerir(&email)
}

#[tauri::command]
async fn mail_conta_salvar(app: tauri::AppHandle, conta: mail::Conta, senha: Option<String>) -> Result<i64, String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let mut k = conta;
        k.email = k.email.trim().to_string();
        if !k.email.contains('@') {
            return Err("escreva o endereço de e-mail completo".into());
        }
        if k.usuario.trim().is_empty() {
            k.usuario = k.email.clone();
        }
        let senha = match senha.filter(|s| !s.is_empty()) {
            Some(s) => s,
            None if k.id != 0 => mail::ler_senha(&e.home, k.id)?,
            None => return Err("falta a senha".into()),
        };
        // confere entrada e saída antes de guardar
        let mut s = mail::conectar(&k, &senha)?;
        let lista = mail::listar_pastas(&mut s)?;
        let _ = s.logout();
        mail::testar_smtp(&k, &senha)?;
        let id = mail::salvar_conta(&*e.banco()?, &k, agora()).map_err(erro)?;
        mail::guardar_senha(&e.home, id, &senha)?;
        mail::gravar_pastas(&*e.banco()?, id, &lista).map_err(erro)?;
        Ok(id)
    })
    .await
}

#[tauri::command]
fn mail_conta_apagar(estado: St, id: i64) -> Result<(), String> {
    mail::apagar_conta(&*estado.banco()?, id).map_err(erro)?;
    mail::apagar_senha(&estado.home, id);
    Ok(())
}

#[tauri::command]
fn mail_pastas(estado: St, conta: i64) -> Result<Vec<mail::Pasta>, String> {
    mail::pastas(&*estado.banco()?, conta).map_err(erro)
}

/// Atualiza a lista de pastas e traz o que é novo na pasta pedida (sem pasta: a caixa de entrada).
#[tauri::command]
async fn mail_sincronizar(app: tauri::AppHandle, conta: i64, pasta: Option<i64>) -> Result<usize, String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let (_, mut s) = mail_sessao(&e, conta)?;
        let lista = mail::listar_pastas(&mut s)?;
        mail::gravar_pastas(&*e.banco()?, conta, &lista).map_err(erro)?;
        let alvo = {
            let c = e.banco()?;
            match pasta {
                Some(p) => c.query_row("SELECT id, nome FROM mail_pastas WHERE id = ?1 AND conta = ?2", [p, conta], |r| Ok((r.get(0)?, r.get(1)?))).ok(),
                None => mail::pasta_com_papel(&c, conta, "entrada").map_err(erro)?,
            }
        };
        let n = match alvo {
            Some((id, nome)) => mail::sincronizar_pasta(&e.banco, &mut s, id, &nome)?,
            None => 0,
        };
        let _ = s.logout();
        Ok(n)
    })
    .await
}

#[tauri::command]
fn mail_lista(estado: St, pasta: i64, busca: String, limite: u32) -> Result<Vec<mail::Resumo>, String> {
    mail::lista(&*estado.banco()?, pasta, &busca, limite.clamp(1, 2000)).map_err(erro)
}

#[tauri::command]
async fn mail_abrir(app: tauri::AppHandle, id: i64) -> Result<mail::Aberta, String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let (conta, pasta, nome, uid) = mail::local(&*e.banco()?, id)?;
        let (guardado, lida, estrela): (Option<Vec<u8>>, bool, bool) = {
            let c = e.banco()?;
            let (l, s) = c.query_row("SELECT lida, estrela FROM mail_msgs WHERE id = ?1", [id], |r| Ok((r.get(0)?, r.get(1)?))).map_err(erro)?;
            (mail::bruto(&c, id).map_err(erro)?, l, s)
        };
        let bytes = match guardado {
            Some(b) => {
                if !lida {
                    if let Ok((_, mut s)) = mail_sessao(&e, conta) {
                        let _ = mail::marcar_servidor(&mut s, &nome, &[uid], "\\Seen", true);
                        let _ = s.logout();
                    }
                }
                b
            }
            None => {
                let (_, mut s) = mail_sessao(&e, conta)?;
                let b = mail::baixar(&mut s, &nome, uid, !lida)?;
                let _ = s.logout();
                mail::gravar_bruto(&*e.banco()?, id, &b).map_err(erro)?;
                b
            }
        };
        mail::marcar_local(&*e.banco()?, &[id], "lida", true)?;
        Ok(mail::abrir(id, conta, pasta, estrela, &bytes))
    })
    .await
}

#[tauri::command]
async fn mail_marcar(app: tauri::AppHandle, ids: Vec<i64>, campo: String, valor: bool) -> Result<(), String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let flag = match campo.as_str() {
            "lida" => "\\Seen",
            "estrela" => "\\Flagged",
            _ => return Err("marca desconhecida".into()),
        };
        let (conta, grupos) = mail_por_pasta(&*e.banco()?, &ids)?;
        mail::marcar_local(&*e.banco()?, &ids, &campo, valor)?;
        if grupos.is_empty() {
            return Ok(());
        }
        let (_, mut s) = mail_sessao(&e, conta)?;
        for (_, nome, uids, _) in &grupos {
            mail::marcar_servidor(&mut s, nome, uids, flag, valor)?;
        }
        let _ = s.logout();
        Ok(())
    })
    .await
}

/// Move para a pasta `destino`. Sem destino: para a lixeira (ou some de vez, se já estiver nela).
#[tauri::command]
async fn mail_mover(app: tauri::AppHandle, ids: Vec<i64>, destino: Option<i64>) -> Result<(), String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let (conta, grupos) = mail_por_pasta(&*e.banco()?, &ids)?;
        if grupos.is_empty() {
            return Ok(());
        }
        let alvo: Option<(i64, String)> = {
            let c = e.banco()?;
            match destino {
                Some(d) => c.query_row("SELECT id, nome FROM mail_pastas WHERE id = ?1 AND conta = ?2", [d, conta], |r| Ok((r.get(0)?, r.get(1)?))).ok(),
                None => mail::pasta_com_papel(&c, conta, "lixeira").map_err(erro)?,
            }
        };
        let (_, mut s) = mail_sessao(&e, conta)?;
        for (pasta, nome, uids, idsg) in &grupos {
            let para = alvo.as_ref().filter(|(id, _)| id != pasta).map(|(_, n)| n.as_str());
            mail::mover_servidor(&mut s, nome, uids, para)?;
            mail::apagar_local(&*e.banco()?, idsg).map_err(erro)?;
        }
        let _ = s.logout();
        Ok(())
    })
    .await
}

#[tauri::command]
async fn mail_enviar(app: tauri::AppHandle, conta: i64, rascunho: mail::Rascunho) -> Result<(), String> {
    na_rede(move || {
        let e = app.state::<Estado>();
        let k = mail::conta(&*e.banco()?, conta)?;
        let senha = mail::ler_senha(&e.home, conta)?;
        let original = match rascunho.responde_a {
            Some(id) => {
                let c = e.banco()?;
                c.query_row("SELECT message_id, referencias FROM mail_msgs WHERE id = ?1", [id], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, String>(1)?)))
                    .ok()
                    .and_then(|(m, r)| m.map(|m| (m, r)))
            }
            None => None,
        };
        let msg = mail::montar(&k, &rascunho, original)?;
        mail::enviar_smtp(&k, &senha, &msg)?;
        // depois de mandar, o resto não pode dar erro na tela: a mensagem já saiu
        if let Ok(mut s) = mail::conectar(&k, &senha) {
            if !mail::guarda_enviados_sozinho(&k) {
                if let Ok(Some((_, nome))) = mail::pasta_com_papel(&*e.banco()?, conta, "enviados") {
                    let _ = s.append_with_flags(&nome, msg.formatted(), &[imap::types::Flag::Seen]);
                }
            }
            if let Some(id) = rascunho.responde_a {
                if let Ok((_, _, nome, uid)) = mail::local(&*e.banco()?, id) {
                    let _ = mail::marcar_servidor(&mut s, &nome, &[uid], "\\Answered", true);
                }
            }
            let _ = s.logout();
        }
        if let Some(id) = rascunho.responde_a {
            let _ = mail::marcar_local(&*e.banco()?, &[id], "respondida", true);
        }
        Ok(())
    })
    .await
}

#[tauri::command]
fn mail_salvar_anexo(estado: St, id: i64, indice: usize, caminho: String) -> Result<(), String> {
    let bytes = mail::bruto(&*estado.banco()?, id).map_err(erro)?.ok_or("abra a mensagem antes")?;
    let dados = mail::anexo(&bytes, indice).ok_or("não achei esse anexo")?;
    std::fs::write(&caminho, dados).map_err(|e| format!("não consegui salvar: {e}"))
}

/// Abre um link de mensagem no navegador do sistema (só http, https e mailto).
#[tauri::command]
fn abrir_link(url: String) -> Result<(), String> {
    let u = url.trim();
    if !(u.starts_with("https://") || u.starts_with("http://") || u.starts_with("mailto:")) || u.chars().any(|c| c.is_control() || c == '"') {
        return Err("esse link não pode ser aberto".into());
    }
    #[cfg(target_os = "windows")]
    let r = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", u]).spawn();
    #[cfg(target_os = "macos")]
    let r = std::process::Command::new("open").arg(u).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let r = std::process::Command::new("xdg-open").arg(u).spawn();
    r.map(|_| ()).map_err(|e| e.to_string())
}
// ---------- open-calendar ----------

fn calendario_mudou(app: &tauri::AppHandle) {
    let _ = app.emit("calendario-mudou", ());
}

#[derive(Serialize)]
struct Periodo {
    eventos: Vec<calendar::Ocorrencia>,
    tarefas: Vec<calendar::TarefaNoDia>,
    mostrar_tarefas: bool,
}

#[tauri::command]
fn cal_agendas(estado: St) -> Result<Vec<calendar::Agenda>, String> {
    calendar::agendas(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn cal_periodo(estado: St, de: i64, ate: i64) -> Result<Periodo, String> {
    let c = estado.banco()?;
    let mostrar_tarefas = launcher::config_ler(&c, "calendario_tarefas").map_err(erro)?.is_none_or(|v| v != "nao");
    Ok(Periodo {
        eventos: calendar::ocorrencias(&c, de, ate).map_err(erro)?,
        tarefas: if mostrar_tarefas { calendar::tarefas_no_periodo(&c, de, ate).map_err(erro)? } else { vec![] },
        mostrar_tarefas,
    })
}

#[tauri::command]
fn cal_criar_agenda(estado: St, nome: String, cor: String) -> Result<i64, String> {
    calendar::criar_agenda(&*estado.banco()?, &nome, &cor, None).map_err(erro)
}

#[tauri::command]
fn cal_atualizar_agenda(app: tauri::AppHandle, estado: St, id: i64, nome: String, cor: String, visivel: bool) -> Result<(), String> {
    calendar::atualizar_agenda(&*estado.banco()?, id, &nome, &cor, visivel).map_err(erro)?;
    calendario_mudou(&app);
    Ok(())
}

#[tauri::command]
fn cal_apagar_agenda(app: tauri::AppHandle, estado: St, id: i64) -> Result<(), String> {
    calendar::apagar_agenda(&*estado.banco()?, id).map_err(erro)?;
    calendario_mudou(&app);
    Ok(())
}

#[tauri::command]
fn cal_ler(estado: St, id: i64) -> Result<Option<calendar::Evento>, String> {
    calendar::ler(&*estado.banco()?, id).map_err(erro)
}

#[tauri::command]
fn cal_salvar(app: tauri::AppHandle, estado: St, evento: calendar::Evento, alcance: calendar::Alcance, ocorrencia: Option<i64>) -> Result<i64, String> {
    let id = calendar::salvar(&*estado.banco()?, &evento, alcance, ocorrencia, agora())?;
    calendario_mudou(&app);
    Ok(id)
}

#[tauri::command]
fn cal_apagar(app: tauri::AppHandle, estado: St, id: i64, alcance: calendar::Alcance, ocorrencia: Option<i64>) -> Result<(), String> {
    calendar::apagar(&*estado.banco()?, id, alcance, ocorrencia)?;
    calendario_mudou(&app);
    Ok(())
}

#[tauri::command]
fn cal_mostrar_tarefas(app: tauri::AppHandle, estado: St, mostrar: bool) -> Result<(), String> {
    launcher::config_gravar(&*estado.banco()?, "calendario_tarefas", if mostrar { "sim" } else { "nao" }).map_err(erro)?;
    calendario_mudou(&app);
    Ok(())
}

#[tauri::command]
fn cal_exportar(estado: St, agenda_id: i64, arquivo: PathBuf) -> Result<(), String> {
    let ics = calendar::exportar_agenda(&*estado.banco()?, agenda_id, agora())?;
    std::fs::write(&arquivo, ics).map_err(|e| format!("não consegui salvar: {e}"))
}

/// Importa um .ics numa agenda nova (nome do calendário do arquivo, ou do arquivo).
#[tauri::command]
fn cal_importar(app: tauri::AppHandle, estado: St, arquivo: PathBuf, cor: String) -> Result<usize, String> {
    let bytes = std::fs::read(&arquivo).map_err(|e| format!("não consegui ler o arquivo: {e}"))?;
    let texto = String::from_utf8_lossy(&bytes);
    let nome = calendar::nome_do_ics(&texto)
        .unwrap_or_else(|| arquivo.file_stem().and_then(|s| s.to_str()).unwrap_or("Importada").to_string());
    let c = estado.banco()?;
    let agenda = calendar::criar_agenda(&c, &nome, &cor, None).map_err(erro)?;
    match calendar::importar_ics(&c, &texto, agenda, agora()) {
        Ok(n) => {
            drop(c);
            calendario_mudou(&app);
            Ok(n)
        }
        Err(e) => {
            let _ = calendar::apagar_agenda(&c, agenda);
            Err(e)
        }
    }
}

/// Assina um calendário por link: cria a agenda e baixa em segundo plano.
#[tauri::command]
fn cal_assinar(app: tauri::AppHandle, estado: St, nome: String, cor: String, url: String) -> Result<i64, String> {
    let url = url.trim().to_string();
    if !["https://", "http://", "webcal://"].iter().any(|p| url.starts_with(p)) {
        return Err("o link precisa começar com https://, http:// ou webcal://".into());
    }
    let id = calendar::criar_agenda(&*estado.banco()?, &nome, &cor, Some(&url)).map_err(erro)?;
    atualizar_assinaturas(app, Some(id), true);
    Ok(id)
}

/// Baixa as assinaturas (todas, ou uma) fora do banco e depois troca os eventos.
fn atualizar_assinaturas(app: tauri::AppHandle, so: Option<i64>, forcar: bool) {
    std::thread::spawn(move || {
        let Some(e) = app.try_state::<Estado>() else { return };
        let alvo: Vec<(i64, String)> = match e.banco() {
            Ok(c) => calendar::agendas(&c)
                .unwrap_or_default()
                .into_iter()
                .filter(|a| so.is_none_or(|i| i == a.id))
                .filter(|a| forcar || a.atualizada_em.is_none_or(|t| agora() - t >= 6 * 60 * 60 * 1000))
                .filter_map(|a| a.url.map(|u| (a.id, u)))
                .collect(),
            Err(_) => return,
        };
        for (id, url) in alvo {
            let baixado = calendar::baixar(&url);
            if let Ok(c) = e.banco() {
                let _ = calendar::atualizar_assinatura(&c, id, baixado, agora());
            }
            calendario_mudou(&app);
        }
    });
}

#[tauri::command]
fn cal_atualizar_assinaturas(app: tauri::AppHandle, id: Option<i64>, forcar: bool) {
    atualizar_assinaturas(app, id, forcar);
}

#[tauri::command]
fn cal_avisos_na_tela(estado: St) -> Result<Vec<calendar::Aviso>, String> {
    calendar::avisos_na_tela(&*estado.banco()?, agora()).map_err(erro)
}

#[tauri::command]
fn cal_adiar(app: tauri::AppHandle, estado: St, evento_id: i64, ocorrencia: i64) -> Result<(), String> {
    calendar::adiar_aviso(&*estado.banco()?, evento_id, ocorrencia, agora()).map_err(erro)?;
    mudou(&app);
    Ok(())
}

#[tauri::command]
fn cal_dispensar(app: tauri::AppHandle, estado: St, evento_id: i64, ocorrencia: i64) -> Result<(), String> {
    calendar::dispensar_aviso(&*estado.banco()?, evento_id, ocorrencia).map_err(erro)?;
    mudou(&app);
    Ok(())
}

// ---------- open-word ----------

fn b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}
fn de_b64(s: &str) -> Result<Vec<u8>, String> {
    base64::engine::general_purpose::STANDARD.decode(s).map_err(|_| "os dados chegaram corrompidos".to_string())
}

/// Lê um arquivo inteiro (documento ou imagem) em base64.
#[tauri::command]
async fn word_ler(caminho: PathBuf) -> Result<String, String> {
    word::ler(&caminho).map(|b| b64(&b))
}

#[tauri::command]
async fn word_gravar(caminho: PathBuf, base64: String, guardar_original: bool) -> Result<Option<String>, String> {
    word::gravar(&caminho, &de_b64(&base64)?, guardar_original).map(|c| c.map(|p| p.display().to_string()))
}

#[tauri::command]
async fn word_gravar_imagens(pasta: PathBuf, imagens: Vec<(String, String)>) -> Result<(), String> {
    let imgs = imagens.into_iter().map(|(n, b)| de_b64(&b).map(|x| (n, x))).collect::<Result<Vec<_>, _>>()?;
    word::gravar_imagens(&pasta, &imgs)
}

#[tauri::command]
fn word_existe(caminho: PathBuf) -> bool {
    caminho.is_file()
}

#[tauri::command]
fn word_marcar_recente(estado: St, caminho: String, titulo: String) -> Result<(), String> {
    word::marcar_recente(&*estado.banco()?, &caminho, &titulo, agora()).map_err(erro)
}

#[tauri::command]
fn word_recentes(estado: St) -> Result<Vec<word::Recente>, String> {
    word::recentes(&*estado.banco()?).map_err(erro)
}

#[tauri::command]
fn word_esquecer(estado: St, caminho: String) -> Result<(), String> {
    word::esquecer(&*estado.banco()?, &caminho).map_err(erro)
}

#[tauri::command]
fn word_rascunhos(estado: St) -> Vec<word::Rascunho> {
    word::rascunhos(&estado.home, "rascunhos")
}

#[tauri::command]
fn word_guardar_rascunho(estado: St, id: String, json: String) -> Result<(), String> {
    word::guardar_rascunho(&estado.home, "rascunhos", &id, &json)
}

#[tauri::command]
fn word_ler_rascunho(estado: St, id: String) -> Result<String, String> {
    word::ler_rascunho(&estado.home, "rascunhos", &id)
}

#[tauri::command]
fn word_apagar_rascunho(estado: St, id: String) -> Result<(), String> {
    word::apagar_rascunho(&estado.home, "rascunhos", &id)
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
        let eventos = app
            .try_state::<Estado>()
            .and_then(|e| e.banco().ok().and_then(|c| calendar::avisos_chegando(&c, agora()).ok()))
            .unwrap_or_default();
        for ev in &eventos {
            let quando = if ev.dia_inteiro {
                "Hoje".to_string()
            } else {
                chrono::TimeZone::timestamp_millis_opt(&chrono::Local, ev.inicio)
                    .earliest()
                    .map(|d| d.format("%H:%M").to_string())
                    .unwrap_or_default()
            };
            let _ = app.notification().builder().title(format!("{} · {quando}", ev.titulo)).body(&ev.agenda).show();
        }
        if !chegando.is_empty() || !eventos.is_empty() {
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
            if escondido() {
                if let Some(j) = app.get_webview_window("main") {
                    let _ = j.set_position(tauri::LogicalPosition::new(-32000.0, -32000.0));
                    let _ = j.set_skip_taskbar(true);
                }
            }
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
            app.manage(excel::Excel::default());
            app.manage(teams::Teams::default());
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
            cal_agendas,
            cal_periodo,
            cal_criar_agenda,
            cal_atualizar_agenda,
            cal_apagar_agenda,
            cal_ler,
            cal_salvar,
            cal_apagar,
            cal_mostrar_tarefas,
            cal_exportar,
            cal_importar,
            cal_assinar,
            cal_atualizar_assinaturas,
            cal_avisos_na_tela,
            cal_adiar,
            cal_dispensar,
            word_ler,
            word_gravar,
            word_gravar_imagens,
            word_existe,
            word_marcar_recente,
            word_recentes,
            word_esquecer,
            word_rascunhos,
            word_guardar_rascunho,
            word_ler_rascunho,
            word_apagar_rascunho,
            slides_marcar_recente,
            slides_recentes,
            slides_rascunhos,
            slides_guardar_rascunho,
            slides_ler_rascunho,
            slides_apagar_rascunho,
            slides_plateia,
            excel::excel_novo,
            excel::excel_abrir,
            excel::excel_abrir_rascunho,
            excel::excel_rascunhos,
            excel::excel_apagar_rascunho,
            excel::excel_recentes,
            excel::excel_salvar,
            excel::excel_salvar_como,
            excel::excel_info,
            excel::excel_janela,
            excel::excel_conteudo,
            excel::excel_definir,
            excel::excel_limpar,
            excel::excel_formatar,
            excel::excel_largura,
            mail_contas,
            mail_sugerir,
            mail_conta_salvar,
            mail_conta_apagar,
            mail_pastas,
            mail_sincronizar,
            mail_lista,
            mail_abrir,
            mail_marcar,
            mail_mover,
            mail_enviar,
            mail_salvar_anexo,
            abrir_link,
            teams_estado,
            teams_entrar,
            teams_sair,
            teams_recuperar,
            teams_salas,
            teams_mensagens,
            teams_enviar,
            teams_enviar_arquivo,
            teams_imagem,
            teams_salvar_arquivo,
            teams_criar_sala,
            teams_conversa,
            teams_entrar_em,
            teams_sair_da_sala,
            teams_convidar,
            teams_lida,
            teams_sinalizar,
            teams_turn,
            excel::excel_altura,
            excel::excel_mesclar,
            excel::excel_filtrar,
            excel::excel_valores_filtro,
            excel::excel_filtrar_coluna,
            excel::excel_classificar,
            excel::excel_regras,
            excel::excel_regras_definir,
            excel::excel_congelar,
            excel::excel_copiar,
            excel::excel_colar,
            excel::excel_linhas_colunas,
            excel::excel_aba_nova,
            excel::excel_aba_renomear,
            excel::excel_aba_apagar,
            excel::excel_desfazer,
            excel::excel_autosoma,
            excel::excel_graficos,
            excel::excel_grafico_criar,
            excel::excel_grafico_mudar,
            excel::excel_grafico_apagar,
            excel::excel_xlsx_base64,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao abrir o Open Office")
        .run(|app, ev| {
            if let tauri::RunEvent::Exit = ev {
                atualizar::instalar_se_pronta(app);
            }
        });
}