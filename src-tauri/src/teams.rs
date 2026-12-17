//! Open Teams: cliente do protocolo Matrix (conta, salas, mensagens, arquivos), com criptografia ponta a ponta.
//! A sessão e a senha do banco local ficam no cofre do sistema; as mensagens ficam no banco da própria biblioteca.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use matrix_sdk::authentication::matrix::MatrixSession;
use matrix_sdk::config::SyncSettings;
use matrix_sdk::media::{MediaFormat, MediaRequestParameters};
use matrix_sdk::room::MessagesOptions;
use matrix_sdk::ruma::api::client::receipt::create_receipt::v3::ReceiptType;
use matrix_sdk::ruma::api::client::room::create_room::v3::{Request as CriarSala, RoomPreset};
use matrix_sdk::ruma::events::receipt::ReceiptThread;
use matrix_sdk::ruma::events::room::member::MembershipState;
use matrix_sdk::ruma::events::room::message::{MessageType, RoomMessageEventContent};
use matrix_sdk::ruma::events::room::MediaSource;
use matrix_sdk::ruma::events::{AnySyncMessageLikeEvent, AnySyncStateEvent, AnySyncTimelineEvent, SyncMessageLikeEvent, SyncStateEvent};
use matrix_sdk::ruma::{EventId, OwnedRoomOrAliasId, RoomId, UInt, UserId};
use matrix_sdk::{Client, LoopCtrl, Room, RoomState};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

const COFRE: &str = "Open Office Teams";
/// Aviso de quem entrou, saiu ou continua numa chamada em grupo (evento de mensagem, não de estado: qualquer membro pode mandar).
pub const GRUPO: &str = "org.openworld.call.member";

#[derive(Default)]
pub struct Teams {
    cliente: tokio::sync::Mutex<Option<Client>>,
    sincronia: Mutex<Option<tauri::async_runtime::JoinHandle<()>>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Eu {
    pub usuario: String,
    pub servidor: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct Sala {
    pub id: String,
    pub nome: String,
    pub topico: Option<String>,
    pub direta: bool,
    pub convite: bool,
    pub convidou: Option<String>,
    pub nao_lidas: u64,
    pub criptografada: bool,
    pub membros: u64,
    pub recente: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Arquivo {
    pub nome: String,
    pub tamanho: Option<u64>,
    pub tipo: Option<String>,
    pub fonte: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Msg {
    pub id: String,
    pub autor: String,
    pub nome_autor: String,
    pub ts: i64,
    /// texto, aviso, imagem, arquivo, evento (entrou/saiu) ou fechada (não deu para decifrar)
    pub tipo: String,
    pub texto: String,
    pub arquivo: Option<Arquivo>,
    pub minha: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Pagina {
    pub msgs: Vec<Msg>,
    pub antes: Option<String>,
}

// ---------- segredos ----------

fn teste() -> bool {
    std::env::var_os("OPEN_OFFICE_HOME").is_some()
}

fn guardar(home: &Path, chave: &str, valor: &str) -> Result<(), String> {
    if teste() {
        return std::fs::write(home.join(format!("teams-{chave}")), valor).map_err(|e| e.to_string());
    }
    keyring::Entry::new(COFRE, chave)
        .and_then(|e| e.set_password(valor))
        .map_err(|e| format!("não consegui guardar no cofre do sistema: {e}"))
}

fn ler(home: &Path, chave: &str) -> Option<String> {
    if teste() {
        return std::fs::read_to_string(home.join(format!("teams-{chave}"))).ok();
    }
    keyring::Entry::new(COFRE, chave).and_then(|e| e.get_password()).ok()
}

fn apagar(home: &Path, chave: &str) {
    if teste() {
        let _ = std::fs::remove_file(home.join(format!("teams-{chave}")));
        return;
    }
    if let Ok(e) = keyring::Entry::new(COFRE, chave) {
        let _ = e.delete_credential();
    }
}

fn pasta(home: &Path) -> PathBuf {
    home.join("teams")
}

/// Senha do banco local da biblioteca: criada uma vez, guardada no cofre.
fn senha_do_banco(home: &Path) -> Result<String, String> {
    if let Some(s) = ler(home, "banco") {
        return Ok(s);
    }
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).map_err(|e| e.to_string())?;
    let s: String = b.iter().map(|x| format!("{x:02x}")).collect();
    guardar(home, "banco", &s)?;
    Ok(s)
}

// ---------- endereços ----------

/// "matrix.org", "https://x" ou "http://127.0.0.1:8008" → como a biblioteca entende.
pub fn normalizar_servidor(s: &str) -> String {
    let s = s.trim().trim_end_matches('/');
    if s.is_empty() {
        return "matrix.org".into();
    }
    s.to_string()
}

/// "ana" + "matrix.org" → "@ana:matrix.org"; "@ana:x.org" fica igual.
pub fn completar_usuario(u: &str, servidor: &str) -> String {
    let u = u.trim();
    if u.starts_with('@') && u.contains(':') {
        return u.to_string();
    }
    let dominio = servidor.trim().trim_start_matches("https://").trim_start_matches("http://").trim_end_matches('/');
    let dominio = dominio.split('/').next().unwrap_or(dominio);
    format!("@{}:{}", u.trim_start_matches('@'), dominio)
}

pub fn erro(e: impl std::fmt::Display) -> String {
    let t = e.to_string();
    if t.contains("M_FORBIDDEN") || t.contains("Invalid username or password") {
        return "usuário ou senha errados".into();
    }
    if t.contains("M_LIMIT_EXCEEDED") {
        return "o servidor pediu para esperar um pouco; tente de novo daqui a pouco".into();
    }
    if t.contains("error sending request") || t.contains("dns") || t.contains("connect") {
        return format!("não consegui falar com o servidor ({t})");
    }
    t
}
// ---------- conta ----------

async fn montar(home: &Path, servidor: &str) -> Result<Client, String> {
    let dir = pasta(home);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let senha = senha_do_banco(home)?;
    let b = Client::builder().sqlite_store(&dir, Some(&senha));
    let b = if servidor.starts_with("http://") || servidor.starts_with("https://") {
        b.homeserver_url(servidor)
    } else {
        b.server_name_or_homeserver_url(servidor)
    };
    b.build().await.map_err(erro)
}

fn eu_de(c: &Client, servidor: &str) -> Eu {
    Eu { usuario: c.user_id().map(|u| u.to_string()).unwrap_or_default(), servidor: servidor.to_string() }
}

fn servidor_guardado(home: &Path) -> Option<String> {
    std::fs::read_to_string(pasta(home).join("servidor.txt")).ok()
}

async fn parar(t: &Teams) {
    if let Some(h) = t.sincronia.lock().unwrap().take() {
        h.abort();
    }
    *t.cliente.lock().await = None;
}

pub async fn entrar(app: &AppHandle, t: &Teams, home: &Path, servidor: &str, usuario: &str, senha: &str) -> Result<Eu, String> {
    parar(t).await;
    let _ = std::fs::remove_dir_all(pasta(home));
    apagar(home, "banco");
    let servidor = normalizar_servidor(servidor);
    let c = montar(home, &servidor).await?;
    c.matrix_auth().login_username(usuario.trim(), senha).initial_device_display_name("Open Office").send().await.map_err(erro)?;
    let s = c.matrix_auth().session().ok_or("o servidor não devolveu a sessão")?;
    guardar(home, "sessao", &serde_json::to_string(&s).map_err(|e| e.to_string())?)?;
    std::fs::write(pasta(home).join("servidor.txt"), &servidor).map_err(|e| e.to_string())?;
    let eu = eu_de(&c, &servidor);
    ligar(app, t, c).await;
    Ok(eu)
}

/// Volta a sessão guardada (se houver) e liga a sincronização.
pub async fn estado(app: &AppHandle, t: &Teams, home: &Path) -> Result<Option<Eu>, String> {
    let servidor = servidor_guardado(home).unwrap_or_default();
    if let Some(c) = t.cliente.lock().await.clone() {
        return Ok(Some(eu_de(&c, &servidor)));
    }
    let (Some(s), false) = (ler(home, "sessao"), servidor.is_empty()) else { return Ok(None) };
    let sessao: MatrixSession = serde_json::from_str(&s).map_err(|e| e.to_string())?;
    let c = montar(home, &servidor).await?;
    c.restore_session(sessao).await.map_err(erro)?;
    let eu = eu_de(&c, &servidor);
    ligar(app, t, c).await;
    Ok(Some(eu))
}

pub async fn sair(t: &Teams, home: &Path) {
    let c = t.cliente.lock().await.clone();
    parar(t).await;
    if let Some(c) = c {
        let _ = c.logout().await;
    }
    apagar(home, "sessao");
    // o banco da biblioteca fecha um pouco depois de soltar o cliente: tenta por até 3 segundos
    for _ in 0..15 {
        if std::fs::remove_dir_all(pasta(home)).is_ok() || !pasta(home).exists() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(200)).await;
    }
    apagar(home, "banco");
}

async fn ligar(app: &AppHandle, t: &Teams, c: Client) {
    *t.cliente.lock().await = Some(c.clone());
    let app = app.clone();
    let h = tauri::async_runtime::spawn(async move {
        loop {
            let a = app.clone();
            let cfg = SyncSettings::default().timeout(std::time::Duration::from_secs(25));
            let r = c
                .sync_with_callback(cfg, move |resp| {
                    let a = a.clone();
                    async move {
                        let r = &resp.rooms;
                        // sinais de chamada (m.call.*) vão direto para a tela, já decifrados
                        for (sala, upd) in r.joined.iter() {
                            for ev in &upd.timeline.events {
                                if let Some(c) = sinal_de_chamada(ev.raw().json().get()) {
                                    let _ = a.emit("teams-chamada", Sinal { sala: sala.to_string(), ..c });
                                }
                            }
                        }
                        let salas: Vec<String> =
                            r.joined.keys().chain(r.invited.keys()).chain(r.left.keys()).map(|x| x.to_string()).collect();
                        if !salas.is_empty() {
                            let _ = a.emit("teams-mudou", salas);
                        }
                        LoopCtrl::Continue
                    }
                })
                .await;
            match r {
                Ok(()) => break,
                Err(e) => {
                    let _ = app.emit("teams-erro", erro(e));
                    tokio::time::sleep(std::time::Duration::from_secs(10)).await;
                }
            }
        }
    });
    *t.sincronia.lock().unwrap() = Some(h);
}

pub async fn cliente(t: &Teams) -> Result<Client, String> {
    t.cliente.lock().await.clone().ok_or_else(|| "entre na sua conta primeiro".into())
}

pub async fn recuperar(c: &Client, chave: &str) -> Result<(), String> {
    c.encryption().recovery().recover(chave.trim()).await.map_err(|e| {
        let t = e.to_string();
        if t.contains("key") || t.contains("Key") { "essa chave de recuperação não confere".into() } else { t }
    })
}

// ---------- chamadas ----------

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Sinal {
    pub sala: String,
    pub tipo: String,
    pub remetente: String,
    pub ts: i64,
    pub conteudo: serde_json::Value,
}

/// Evento bruto → sinal de chamada (só m.call.*).
pub fn sinal_de_chamada(json: &str) -> Option<Sinal> {
    let v: serde_json::Value = serde_json::from_str(json).ok()?;
    let tipo = v.get("type")?.as_str()?;
    if !tipo.starts_with("m.call.") && tipo != GRUPO {
        return None;
    }
    Some(Sinal {
        sala: String::new(),
        tipo: tipo.to_string(),
        remetente: v.get("sender")?.as_str()?.to_string(),
        ts: v.get("origin_server_ts").and_then(|t| t.as_i64()).unwrap_or(0),
        conteudo: v.get("content").cloned().unwrap_or_default(),
    })
}

pub async fn sinalizar(c: &Client, id: &str, tipo: &str, conteudo: serde_json::Value) -> Result<(), String> {
    if !tipo.starts_with("m.call.") && tipo != GRUPO {
        return Err("tipo de sinal inválido".into());
    }
    sala_de(c, id)?.send_raw(tipo, conteudo).await.map_err(erro)?;
    Ok(())
}

#[derive(Serialize, Clone, Debug, Default)]
pub struct Turn {
    pub uris: Vec<String>,
    pub usuario: String,
    pub senha: String,
}

/// Servidores TURN do próprio servidor Matrix (vazio se ele não tiver).
pub async fn turn(c: &Client) -> Turn {
    use matrix_sdk::ruma::api::client::voip::get_turn_server_info::v3::Request;
    match c.send(Request::new()).await {
        Ok(r) => Turn { uris: r.uris, usuario: r.username, senha: r.password },
        Err(_) => Turn::default(),
    }
}

// ---------- salas ----------

fn sala_de(c: &Client, id: &str) -> Result<Room, String> {
    let id = RoomId::parse(id).map_err(|e| e.to_string())?;
    c.get_room(&id).ok_or_else(|| "essa conversa não existe mais".into())
}

pub async fn salas(c: &Client) -> Vec<Sala> {
    let mut v = Vec::new();
    for r in c.rooms() {
        let estado = r.state();
        if !matches!(estado, RoomState::Joined | RoomState::Invited) || r.is_space() {
            continue;
        }
        let convite = estado == RoomState::Invited;
        let convidou = if convite {
            r.invite_details().await.ok().and_then(|d| d.inviter).map(|m| m.name().to_string())
        } else {
            None
        };
        let n = r.unread_notification_counts();
        v.push(Sala {
            id: r.room_id().to_string(),
            nome: r.display_name().await.map(|n| n.to_string()).unwrap_or_else(|_| r.room_id().to_string()),
            topico: r.topic(),
            direta: r.is_direct().await.unwrap_or(false),
            convite,
            convidou,
            nao_lidas: n.notification_count.max(r.num_unread_messages()),
            criptografada: r.encryption_state().is_encrypted(),
            membros: r.joined_members_count(),
            recente: r.recency_stamp().map(u64::from).unwrap_or(0),
        });
    }
    v.sort_by(|a, b| b.convite.cmp(&a.convite).then(b.recente.cmp(&a.recente)).then(a.nome.to_lowercase().cmp(&b.nome.to_lowercase())));
    v
}

pub async fn criar_sala(c: &Client, nome: &str, topico: &str, convidar: &[String]) -> Result<String, String> {
    use matrix_sdk::ruma::events::room::encryption::RoomEncryptionEventContent;
    use matrix_sdk::ruma::events::InitialStateEvent;
    let mut ids = Vec::new();
    for u in convidar.iter().filter(|u| !u.trim().is_empty()) {
        ids.push(UserId::parse(u.trim()).map_err(|_| format!("endereço inválido: {u} (o certo é @nome:servidor)"))?);
    }
    let mut req = CriarSala::new();
    req.name = Some(nome.trim().to_string());
    if !topico.trim().is_empty() {
        req.topic = Some(topico.trim().to_string());
    }
    req.invite = ids;
    req.preset = Some(RoomPreset::PrivateChat);
    req.initial_state = vec![InitialStateEvent::with_empty_state_key(RoomEncryptionEventContent::with_recommended_defaults()).to_raw_any()];
    let r = c.create_room(req).await.map_err(erro)?;
    Ok(r.room_id().to_string())
}

pub async fn conversa_direta(c: &Client, usuario: &str) -> Result<String, String> {
    let u = UserId::parse(usuario.trim()).map_err(|_| "endereço inválido (o certo é @nome:servidor)".to_string())?;
    if let Some(r) = c.get_dm_room(&u) {
        return Ok(r.room_id().to_string());
    }
    let r = c.create_dm(&u).await.map_err(erro)?;
    Ok(r.room_id().to_string())
}

pub async fn entrar_em(c: &Client, id: &str) -> Result<String, String> {
    if let Some(r) = RoomId::parse(id.trim()).ok().and_then(|i| c.get_room(&i)) {
        if r.state() == RoomState::Invited {
            r.join().await.map_err(erro)?;
            return Ok(r.room_id().to_string());
        }
    }
    let alvo = OwnedRoomOrAliasId::try_from(id.trim()).map_err(|_| "endereço de sala inválido (o certo é #nome:servidor ou !id:servidor)".to_string())?;
    let r = c.join_room_by_id_or_alias(&alvo, &[]).await.map_err(erro)?;
    Ok(r.room_id().to_string())
}

pub async fn sair_da_sala(c: &Client, id: &str) -> Result<(), String> {
    sala_de(c, id)?.leave().await.map_err(erro)
}

pub async fn convidar(c: &Client, id: &str, usuario: &str) -> Result<(), String> {
    let u = UserId::parse(usuario.trim()).map_err(|_| "endereço inválido (o certo é @nome:servidor)".to_string())?;
    sala_de(c, id)?.invite_user_by_id(&u).await.map_err(erro)
}

pub async fn marcar_lida(c: &Client, id: &str, evento: &str) -> Result<(), String> {
    let e = EventId::parse(evento).map_err(|e| e.to_string())?;
    sala_de(c, id)?.send_single_receipt(ReceiptType::Read, ReceiptThread::Unthreaded, e).await.map_err(erro)
}
// ---------- mensagens ----------

fn parte_local(u: &str) -> String {
    u.trim_start_matches('@').split(':').next().unwrap_or(u).to_string()
}

fn info(tamanho: Option<UInt>, tipo: Option<&String>) -> (Option<u64>, Option<String>) {
    (tamanho.map(u64::from), tipo.cloned())
}

fn anexo(nome: &str, fonte: &MediaSource, tamanho: Option<u64>, tipo: Option<String>) -> Option<Arquivo> {
    Some(Arquivo { nome: nome.to_string(), tamanho, tipo, fonte: serde_json::to_string(fonte).ok()? })
}

/// Um evento da linha do tempo → mensagem para a tela (None = não mostra).
pub fn converter(ev: &AnySyncTimelineEvent, eu: &str) -> Option<Msg> {
    let autor = ev.sender().to_string();
    let base = |tipo: &str, texto: String, arquivo: Option<Arquivo>| Msg {
        id: ev.event_id().to_string(),
        nome_autor: parte_local(&autor),
        autor: autor.clone(),
        ts: u64::from(ev.origin_server_ts().0) as i64,
        tipo: tipo.into(),
        texto,
        arquivo,
        minha: autor == eu,
    };
    match ev {
        AnySyncTimelineEvent::MessageLike(m) => match m {
            AnySyncMessageLikeEvent::RoomMessage(SyncMessageLikeEvent::Original(o)) => Some(match &o.content.msgtype {
                MessageType::Text(t) => base("texto", t.body.clone(), None),
                MessageType::Emote(t) => base("texto", format!("* {} {}", parte_local(&autor), t.body), None),
                MessageType::Notice(t) => base("aviso", t.body.clone(), None),
                MessageType::Image(i) => {
                    let nome = i.filename.clone().unwrap_or_else(|| i.body.clone());
                    let (t, m) = i.info.as_ref().map(|x| info(x.size, x.mimetype.as_ref())).unwrap_or_default();
                    base("imagem", String::new(), anexo(&nome, &i.source, t, m))
                }
                MessageType::File(f) => {
                    let nome = f.filename.clone().unwrap_or_else(|| f.body.clone());
                    let (t, m) = f.info.as_ref().map(|x| info(x.size, x.mimetype.as_ref())).unwrap_or_default();
                    base("arquivo", String::new(), anexo(&nome, &f.source, t, m))
                }
                MessageType::Video(f) => {
                    let nome = f.filename.clone().unwrap_or_else(|| f.body.clone());
                    let (t, m) = f.info.as_ref().map(|x| info(x.size, x.mimetype.as_ref())).unwrap_or_default();
                    base("arquivo", String::new(), anexo(&nome, &f.source, t, m))
                }
                MessageType::Audio(f) => {
                    let nome = f.filename.clone().unwrap_or_else(|| f.body.clone());
                    let (t, m) = f.info.as_ref().map(|x| info(x.size, x.mimetype.as_ref())).unwrap_or_default();
                    base("arquivo", String::new(), anexo(&nome, &f.source, t, m))
                }
                outro => base("texto", outro.body().to_string(), None),
            }),
            AnySyncMessageLikeEvent::RoomEncrypted(_) => Some(base("fechada", String::new(), None)),
            // convites entre pares de uma chamada em grupo não aparecem um por um
            AnySyncMessageLikeEvent::CallInvite(SyncMessageLikeEvent::Original(o)) if o.content.invitee.is_some() => None,
            AnySyncMessageLikeEvent::CallInvite(SyncMessageLikeEvent::Original(o)) => {
                let tipo = if o.content.offer.sdp.contains("m=video") { "vídeo" } else { "voz" };
                Some(base("evento", format!("{} começou uma chamada de {tipo}", parte_local(&autor)), None))
            }
            AnySyncMessageLikeEvent::CallHangup(_) => Some(base("evento", "Chamada encerrada".into(), None)),
            AnySyncMessageLikeEvent::CallReject(_) => Some(base("evento", format!("{} recusou a chamada", parte_local(&autor)), None)),
            _ => None,
        },
        AnySyncTimelineEvent::State(s) => match s {
            AnySyncStateEvent::RoomMember(SyncStateEvent::Original(m)) => {
                let quem = m.content.displayname.clone().unwrap_or_else(|| parte_local(m.state_key.as_str()));
                let antes = m.unsigned.prev_content.as_ref().map(|p| p.membership.clone());
                let texto = match &m.content.membership {
                    MembershipState::Join if antes == Some(MembershipState::Join) => return None,
                    MembershipState::Join => format!("{quem} entrou"),
                    MembershipState::Invite => format!("{} convidou {quem}", parte_local(&autor)),
                    MembershipState::Leave if m.state_key.as_str() == autor => format!("{quem} saiu"),
                    MembershipState::Leave if antes == Some(MembershipState::Invite) => format!("{quem} recusou o convite"),
                    MembershipState::Leave | MembershipState::Ban => format!("{quem} foi tirado da conversa"),
                    _ => return None,
                };
                Some(base("evento", texto, None))
            }
            AnySyncStateEvent::RoomName(SyncStateEvent::Original(n)) => {
                Some(base("evento", format!("{} mudou o nome para \u{201c}{}\u{201d}", parte_local(&autor), n.content.name), None))
            }
            AnySyncStateEvent::RoomTopic(SyncStateEvent::Original(n)) => {
                Some(base("evento", format!("{} mudou o assunto: {}", parte_local(&autor), n.content.topic), None))
            }
            _ => None,
        },
    }
}

pub async fn mensagens(c: &Client, id: &str, antes: Option<String>) -> Result<Pagina, String> {
    let r = sala_de(c, id)?;
    let mut o = MessagesOptions::backward().from(antes.as_deref());
    o.limit = UInt::from(40u32);
    let m = r.messages(o).await.map_err(erro)?;
    let eu = c.user_id().map(|u| u.to_string()).unwrap_or_default();
    let mut nomes = std::collections::HashMap::<String, String>::new();
    let mut msgs = Vec::new();
    let mut do_grupo = std::collections::HashSet::<String>::new();
    for ev in m.chunk.iter().rev() {
        if let Some(s) = sinal_de_chamada(ev.raw().json().get()) {
            let call = s.conteudo.get("call_id").and_then(|v| v.as_str()).unwrap_or_default().to_string();
            if s.conteudo.get("conf_id").is_some() && !call.is_empty() {
                do_grupo.insert(call.clone());
            }
            if do_grupo.contains(&call) && s.tipo != GRUPO {
                continue;
            }
            if s.tipo == GRUPO {
                let acao = s.conteudo.get("acao").and_then(|v| v.as_str()).unwrap_or_default();
                let quem = parte_local(&s.remetente);
                let texto = match acao {
                    "entrou" => format!("{quem} entrou na chamada em grupo"),
                    "saiu" => format!("{quem} saiu da chamada em grupo"),
                    _ => continue,
                };
                let id = ev.event_id().map(|e| e.to_string()).unwrap_or_default();
                msgs.push(Msg { id, nome_autor: quem, autor: s.remetente, ts: s.ts, tipo: "evento".into(), texto, arquivo: None, minha: false });
                continue;
            }
        }
        let Ok(a) = ev.raw().deserialize() else { continue };
        let Some(mut x) = converter(&a, &eu) else { continue };
        if !nomes.contains_key(&x.autor) {
            let n = match UserId::parse(x.autor.as_str()) {
                Ok(u) => r.get_member_no_sync(&u).await.ok().flatten().map(|m| m.name().to_string()),
                Err(_) => None,
            };
            nomes.insert(x.autor.clone(), n.unwrap_or_else(|| x.nome_autor.clone()));
        }
        x.nome_autor = nomes[&x.autor].clone();
        msgs.push(x);
    }
    let antes = if m.chunk.is_empty() { None } else { m.end };
    Ok(Pagina { msgs, antes })
}

pub async fn enviar(c: &Client, id: &str, texto: &str) -> Result<String, String> {
    let r = sala_de(c, id)?;
    let res = r.send(RoomMessageEventContent::text_markdown(texto)).await.map_err(erro)?;
    Ok(res.response.event_id.to_string())
}

pub async fn enviar_arquivo(c: &Client, id: &str, caminho: &Path) -> Result<(), String> {
    use matrix_sdk::attachment::AttachmentConfig;
    let r = sala_de(c, id)?;
    let dados = std::fs::read(caminho).map_err(|e| format!("não consegui ler o arquivo: {e}"))?;
    if dados.len() > 50 * 1024 * 1024 {
        return Err("o arquivo passa de 50 MB".into());
    }
    let nome = caminho.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "arquivo".into());
    let tipo = mime_guess::from_path(caminho).first_or_octet_stream();
    r.send_attachment(nome, &tipo, dados, AttachmentConfig::new()).await.map_err(erro)?;
    Ok(())
}

pub async fn midia(c: &Client, fonte: &str) -> Result<Vec<u8>, String> {
    let source: MediaSource = serde_json::from_str(fonte).map_err(|e| e.to_string())?;
    c.media()
        .get_media_content(&MediaRequestParameters { source, format: MediaFormat::File }, true)
        .await
        .map_err(erro)
}

#[cfg(test)]
mod testes {
    use super::*;
    use matrix_sdk::ruma::serde::Raw;

    fn ev(j: serde_json::Value) -> AnySyncTimelineEvent {
        Raw::<AnySyncTimelineEvent>::from_json_string(j.to_string()).unwrap().deserialize().unwrap()
    }

    #[test]
    fn le_sinais_de_chamada() {
        let s = sinal_de_chamada(r#"{"type":"m.call.invite","sender":"@bia:x.org","origin_server_ts":5,"content":{"call_id":"c1","party_id":"p","version":"1","lifetime":60000,"offer":{"type":"offer","sdp":"v=0 m=video"}}}"#).unwrap();
        assert_eq!((s.tipo.as_str(), s.remetente.as_str(), s.ts), ("m.call.invite", "@bia:x.org", 5));
        assert_eq!(s.conteudo["call_id"], "c1");
        assert!(sinal_de_chamada(r#"{"type":"m.room.message","sender":"@bia:x.org","content":{}}"#).is_none());
        let ev = ev(serde_json::json!({"type":"m.call.invite","event_id":"$9","sender":"@bia:x.org","origin_server_ts":1,
            "content":{"call_id":"c1","party_id":"p","version":"1","lifetime":60000,"offer":{"type":"offer","sdp":"v=0\r\nm=audio 9\r\nm=video 9\r\n"}}}));
        assert_eq!(converter(&ev, "@ana:x.org").unwrap().texto, "bia começou uma chamada de vídeo");
    }

    #[test]
    fn completa_enderecos() {
        assert_eq!(completar_usuario("ana", "matrix.org"), "@ana:matrix.org");
        assert_eq!(completar_usuario("@ana:x.org", "matrix.org"), "@ana:x.org");
        assert_eq!(completar_usuario("bia", "http://127.0.0.1:8008"), "@bia:127.0.0.1:8008");
        assert_eq!(normalizar_servidor(" https://m.x.org/ "), "https://m.x.org");
        assert_eq!(normalizar_servidor(""), "matrix.org");
    }

    #[test]
    fn converte_texto_arquivo_e_eventos() {
        let t = ev(serde_json::json!({"type":"m.room.message","event_id":"$1","sender":"@bia:x.org","origin_server_ts":1700000000000u64,
            "content":{"msgtype":"m.text","body":"Oi, tudo bem?"}}));
        let m = converter(&t, "@ana:x.org").unwrap();
        assert_eq!((m.tipo.as_str(), m.texto.as_str(), m.minha, m.nome_autor.as_str()), ("texto", "Oi, tudo bem?", false, "bia"));
        assert_eq!(m.ts, 1700000000000);

        let f = ev(serde_json::json!({"type":"m.room.message","event_id":"$2","sender":"@ana:x.org","origin_server_ts":1,
            "content":{"msgtype":"m.file","body":"plano.pdf","url":"mxc://x.org/abc","info":{"size":2048,"mimetype":"application/pdf"}}}));
        let m = converter(&f, "@ana:x.org").unwrap();
        assert!(m.minha);
        let a = m.arquivo.unwrap();
        assert_eq!((a.nome.as_str(), a.tamanho, a.tipo.as_deref()), ("plano.pdf", Some(2048), Some("application/pdf")));
        assert!(a.fonte.contains("mxc://x.org/abc"));

        let e = ev(serde_json::json!({"type":"m.room.encrypted","event_id":"$3","sender":"@bia:x.org","origin_server_ts":1,
            "content":{"algorithm":"m.megolm.v1.aes-sha2","ciphertext":"x","sender_key":"k","session_id":"s","device_id":"D"}}));
        assert_eq!(converter(&e, "@ana:x.org").unwrap().tipo, "fechada");

        let j = ev(serde_json::json!({"type":"m.room.member","event_id":"$4","sender":"@bia:x.org","state_key":"@bia:x.org","origin_server_ts":1,
            "content":{"membership":"join","displayname":"Bia"}}));
        assert_eq!(converter(&j, "@ana:x.org").unwrap().texto, "Bia entrou");
        let p = ev(serde_json::json!({"type":"m.room.member","event_id":"$5","sender":"@bia:x.org","state_key":"@bia:x.org","origin_server_ts":1,
            "content":{"membership":"join","displayname":"Bia S."},"unsigned":{"prev_content":{"membership":"join","displayname":"Bia"}}}));
        assert!(converter(&p, "@ana:x.org").is_none());
        let s = ev(serde_json::json!({"type":"m.room.member","event_id":"$6","sender":"@bia:x.org","state_key":"@bia:x.org","origin_server_ts":1,
            "content":{"membership":"leave"}}));
        assert_eq!(converter(&s, "@ana:x.org").unwrap().texto, "bia saiu");
    }
}