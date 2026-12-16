//! Open Mail (specs/016): contas IMAP/SMTP, cópia local no SQLite, senha no cofre do sistema.
use mail_parser::{HeaderValue, MessageParser, MimeHeaders};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::net::{TcpStream, ToSocketAddrs};
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

/// Quantas mensagens de cada pasta vêm na primeira vez (as mais novas).
pub const PRIMEIRA_CARGA: u32 = 300;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Conta {
    pub id: i64,
    pub nome: String,
    pub email: String,
    pub usuario: String,
    pub imap_host: String,
    pub imap_porta: u16,
    /// "tls" ou "nenhuma" (só no próprio computador, para testes)
    pub imap_seguranca: String,
    pub smtp_host: String,
    pub smtp_porta: u16,
    /// "tls", "starttls" ou "nenhuma"
    pub smtp_seguranca: String,
    pub assinatura: String,
}

#[derive(Serialize, Debug, Clone)]
pub struct Pasta {
    pub id: i64,
    pub conta: i64,
    pub nome: String,
    pub titulo: String,
    pub papel: Option<String>,
    pub nao_lidas: i64,
}

#[derive(Serialize, Debug, Clone)]
pub struct Resumo {
    pub id: i64,
    pub pasta: i64,
    pub de: String,
    pub para: String,
    pub assunto: String,
    pub data: i64,
    pub lida: bool,
    pub estrela: bool,
    pub respondida: bool,
    pub anexo: bool,
}

#[derive(Serialize, Debug, Clone)]
pub struct AnexoInfo {
    pub indice: usize,
    pub nome: String,
    pub tipo: String,
    pub tamanho: usize,
}

#[derive(Serialize, Debug, Clone)]
pub struct Aberta {
    pub id: i64,
    pub conta: i64,
    pub pasta: i64,
    pub de: String,
    pub para: String,
    pub cc: String,
    pub responder_para: String,
    pub assunto: String,
    pub data: i64,
    pub estrela: bool,
    pub html: Option<String>,
    pub texto: String,
    pub anexos: Vec<AnexoInfo>,
}

#[derive(Deserialize, Debug, Clone, Default)]
pub struct Rascunho {
    pub para: String,
    pub cc: String,
    pub cco: String,
    pub assunto: String,
    pub texto: String,
    pub anexos: Vec<String>,
    pub responde_a: Option<i64>,
}

// ---------- configuração sugerida pelo endereço ----------

pub fn sugerir(email: &str) -> Conta {
    let email = email.trim();
    let dominio = email.rsplit('@').next().unwrap_or("").to_lowercase();
    let (imap, smtp, porta, seg): (String, String, u16, &str) = match dominio.as_str() {
        "gmail.com" | "googlemail.com" => ("imap.gmail.com".into(), "smtp.gmail.com".into(), 465, "tls"),
        "outlook.com" | "hotmail.com" | "live.com" | "msn.com" | "outlook.com.br" | "hotmail.com.br" => ("outlook.office365.com".into(), "smtp-mail.outlook.com".into(), 587, "starttls"),
        "yahoo.com" | "yahoo.com.br" | "ymail.com" => ("imap.mail.yahoo.com".into(), "smtp.mail.yahoo.com".into(), 465, "tls"),
        "icloud.com" | "me.com" | "mac.com" => ("imap.mail.me.com".into(), "smtp.mail.me.com".into(), 587, "starttls"),
        "zoho.com" => ("imap.zoho.com".into(), "smtp.zoho.com".into(), 465, "tls"),
        "uol.com.br" => ("imap.uol.com.br".into(), "smtp.uol.com.br".into(), 587, "starttls"),
        "terra.com.br" => ("imap.terra.com.br".into(), "smtp.terra.com.br".into(), 587, "starttls"),
        d => (format!("imap.{d}"), format!("smtp.{d}"), 465, "tls"),
    };
    Conta {
        id: 0,
        nome: String::new(),
        email: email.into(),
        usuario: email.into(),
        imap_host: imap,
        imap_porta: 993,
        imap_seguranca: "tls".into(),
        smtp_host: smtp,
        smtp_porta: porta,
        smtp_seguranca: seg.into(),
        assinatura: String::new(),
    }
}

// ---------- contas ----------

fn conta_da_linha(r: &rusqlite::Row) -> rusqlite::Result<Conta> {
    Ok(Conta {
        id: r.get(0)?,
        nome: r.get(1)?,
        email: r.get(2)?,
        usuario: r.get(3)?,
        imap_host: r.get(4)?,
        imap_porta: r.get(5)?,
        imap_seguranca: r.get(6)?,
        smtp_host: r.get(7)?,
        smtp_porta: r.get(8)?,
        smtp_seguranca: r.get(9)?,
        assinatura: r.get(10)?,
    })
}
const COLUNAS_CONTA: &str = "id, nome, email, usuario, imap_host, imap_porta, imap_seguranca, smtp_host, smtp_porta, smtp_seguranca, assinatura";

pub fn contas(c: &Connection) -> rusqlite::Result<Vec<Conta>> {
    let mut q = c.prepare(&format!("SELECT {COLUNAS_CONTA} FROM mail_contas ORDER BY id"))?;
    let v = q.query_map([], conta_da_linha)?.collect();
    v
}

pub fn conta(c: &Connection, id: i64) -> Result<Conta, String> {
    c.query_row(&format!("SELECT {COLUNAS_CONTA} FROM mail_contas WHERE id = ?1"), [id], conta_da_linha)
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "essa conta não existe mais".into())
}

pub fn salvar_conta(c: &Connection, k: &Conta, agora: i64) -> rusqlite::Result<i64> {
    if k.id == 0 {
        c.execute(
            "INSERT INTO mail_contas (nome, email, usuario, imap_host, imap_porta, imap_seguranca, smtp_host, smtp_porta, smtp_seguranca, assinatura, criado) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
            params![k.nome, k.email, k.usuario, k.imap_host, k.imap_porta, k.imap_seguranca, k.smtp_host, k.smtp_porta, k.smtp_seguranca, k.assinatura, agora],
        )?;
        Ok(c.last_insert_rowid())
    } else {
        c.execute(
            "UPDATE mail_contas SET nome=?2, email=?3, usuario=?4, imap_host=?5, imap_porta=?6, imap_seguranca=?7, smtp_host=?8, smtp_porta=?9, smtp_seguranca=?10, assinatura=?11 WHERE id=?1",
            params![k.id, k.nome, k.email, k.usuario, k.imap_host, k.imap_porta, k.imap_seguranca, k.smtp_host, k.smtp_porta, k.smtp_seguranca, k.assinatura],
        )?;
        Ok(k.id)
    }
}

pub fn apagar_conta(c: &Connection, id: i64) -> rusqlite::Result<()> {
    c.execute("DELETE FROM mail_contas WHERE id = ?1", [id])?;
    Ok(())
}

// ---------- senha no cofre ----------

/// Nos testes (OPEN_OFFICE_HOME) a senha vai para um arquivo dentro da pasta de teste, para não sujar o cofre.
pub fn guardar_senha(home: &Path, conta: i64, senha: &str) -> Result<(), String> {
    if std::env::var_os("OPEN_OFFICE_HOME").is_some() {
        return std::fs::write(home.join(format!("senha-teste-{conta}")), senha).map_err(|e| e.to_string());
    }
    keyring::Entry::new("Open Office Mail", &format!("conta-{conta}"))
        .and_then(|e| e.set_password(senha))
        .map_err(|e| format!("não consegui guardar a senha no cofre do sistema: {e}"))
}

pub fn ler_senha(home: &Path, conta: i64) -> Result<String, String> {
    if std::env::var_os("OPEN_OFFICE_HOME").is_some() {
        return std::fs::read_to_string(home.join(format!("senha-teste-{conta}"))).map_err(|_| "falta a senha desta conta".into());
    }
    keyring::Entry::new("Open Office Mail", &format!("conta-{conta}"))
        .and_then(|e| e.get_password())
        .map_err(|_| "a senha desta conta sumiu do cofre do sistema; abra a conta e digite de novo".into())
}

pub fn apagar_senha(home: &Path, conta: i64) {
    if std::env::var_os("OPEN_OFFICE_HOME").is_some() {
        let _ = std::fs::remove_file(home.join(format!("senha-teste-{conta}")));
        return;
    }
    if let Ok(e) = keyring::Entry::new("Open Office Mail", &format!("conta-{conta}")) {
        let _ = e.delete_credential();
    }
}
// ---------- nomes de pasta ----------

/// Nomes de pasta do IMAP vêm em "UTF-7 modificado" (RFC 3501): "Itens Exclu&AO0-dos" → "Itens Excluídos".
pub fn decodificar_utf7(s: &str) -> String {
    use base64::Engine;
    let mut out = String::new();
    let mut resto = s;
    while let Some(i) = resto.find('&') {
        out.push_str(&resto[..i]);
        let depois = &resto[i + 1..];
        let Some(fim) = depois.find('-') else {
            out.push_str(&resto[i..]);
            return out;
        };
        let pedaco = &depois[..fim];
        if pedaco.is_empty() {
            out.push('&');
        } else {
            let b64 = pedaco.replace(',', "/");
            match base64::engine::general_purpose::STANDARD_NO_PAD.decode(b64.trim_end_matches('=')) {
                Ok(bytes) => {
                    let u: Vec<u16> = bytes.chunks(2).filter(|c| c.len() == 2).map(|c| u16::from_be_bytes([c[0], c[1]])).collect();
                    out.push_str(&String::from_utf16_lossy(&u));
                }
                Err(_) => out.push_str(&resto[i..i + 2 + fim]),
            }
        }
        resto = &depois[fim + 1..];
    }
    out.push_str(resto);
    out
}

pub fn papel_da_pasta(nome: &str, atributos: &[String], separador: Option<&str>) -> Option<&'static str> {
    for a in atributos {
        match a.to_ascii_lowercase().as_str() {
            "\\sent" => return Some("enviados"),
            "\\drafts" => return Some("rascunhos"),
            "\\trash" => return Some("lixeira"),
            "\\junk" => return Some("spam"),
            "\\archive" | "\\all" => return Some("arquivo"),
            _ => {}
        }
    }
    if nome.eq_ignore_ascii_case("INBOX") {
        return Some("entrada");
    }
    let ultimo = separador.and_then(|s| nome.rsplit(s).next()).unwrap_or(nome);
    match decodificar_utf7(ultimo).to_lowercase().as_str() {
        "sent" | "sent items" | "sent mail" | "sent messages" | "enviados" | "itens enviados" | "enviadas" => Some("enviados"),
        "drafts" | "rascunhos" => Some("rascunhos"),
        "trash" | "deleted items" | "deleted messages" | "bin" | "lixeira" | "itens excluídos" | "excluídos" => Some("lixeira"),
        "spam" | "junk" | "junk e-mail" | "junk email" | "lixo eletrônico" | "bulk mail" => Some("spam"),
        "archive" | "arquivo" | "arquivos" | "all mail" | "todos os e-mails" => Some("arquivo"),
        _ => None,
    }
}

fn titulo(nome: &str, papel: Option<&str>) -> String {
    match papel {
        Some("entrada") => "Caixa de entrada".into(),
        Some("enviados") => "Enviados".into(),
        Some("rascunhos") => "Rascunhos".into(),
        Some("lixeira") => "Lixeira".into(),
        Some("spam") => "Spam".into(),
        Some("arquivo") => "Arquivo".into(),
        _ => decodificar_utf7(nome),
    }
}

const ORDEM_PAPEL: &str = "CASE papel WHEN 'entrada' THEN 0 WHEN 'rascunhos' THEN 1 WHEN 'enviados' THEN 2 WHEN 'arquivo' THEN 3 WHEN 'spam' THEN 4 WHEN 'lixeira' THEN 5 ELSE 6 END";

pub fn pastas(c: &Connection, conta: i64) -> rusqlite::Result<Vec<Pasta>> {
    let mut q = c.prepare(&format!(
        "SELECT p.id, p.conta, p.nome, p.papel, (SELECT COUNT(*) FROM mail_msgs m WHERE m.pasta = p.id AND m.lida = 0)
         FROM mail_pastas p WHERE p.conta = ?1 ORDER BY {ORDEM_PAPEL}, p.nome COLLATE NOCASE"
    ))?;
    let v = q
        .query_map([conta], |r| {
            let nome: String = r.get(2)?;
            let papel: Option<String> = r.get(3)?;
            Ok(Pasta { id: r.get(0)?, conta: r.get(1)?, titulo: titulo(&nome, papel.as_deref()), nome, papel, nao_lidas: r.get(4)? })
        })?
        .collect();
    v
}

pub fn pasta_com_papel(c: &Connection, conta: i64, papel: &str) -> rusqlite::Result<Option<(i64, String)>> {
    c.query_row("SELECT id, nome FROM mail_pastas WHERE conta = ?1 AND papel = ?2 ORDER BY id LIMIT 1", params![conta, papel], |r| Ok((r.get(0)?, r.get(1)?)))
        .optional()
}

/// Troca a lista de pastas pela que o servidor mandou (as que sumiram saem com as mensagens).
pub fn gravar_pastas(c: &Connection, conta: i64, lista: &[(String, Option<&'static str>)]) -> rusqlite::Result<()> {
    let tx = c.unchecked_transaction()?;
    for (nome, papel) in lista {
        tx.execute(
            "INSERT INTO mail_pastas (conta, nome, papel) VALUES (?1, ?2, ?3) ON CONFLICT (conta, nome) DO UPDATE SET papel = excluded.papel",
            params![conta, nome, papel],
        )?;
    }
    let nomes: Vec<&str> = lista.iter().map(|(n, _)| n.as_str()).collect();
    let mut q = tx.prepare("SELECT id, nome FROM mail_pastas WHERE conta = ?1")?;
    let existentes: Vec<(i64, String)> = q.query_map([conta], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    drop(q);
    for (id, nome) in existentes {
        if !nomes.contains(&nome.as_str()) {
            tx.execute("DELETE FROM mail_pastas WHERE id = ?1", [id])?;
        }
    }
    tx.commit()
}

// ---------- mensagens no banco ----------

#[derive(Debug, Default, Clone, PartialEq)]
pub struct Cabecalho {
    pub message_id: Option<String>,
    pub referencias: String,
    pub de: String,
    pub para: String,
    pub cc: String,
    pub responder_para: String,
    pub assunto: String,
    pub data: i64,
    pub anexo: bool,
}

fn enderecos(a: Option<&mail_parser::Address>) -> String {
    let Some(a) = a else { return String::new() };
    a.iter()
        .filter_map(|x| {
            let email = x.address()?;
            Some(match x.name() {
                Some(n) if !n.trim().is_empty() && n != email => format!("{} <{}>", n.trim(), email),
                _ => email.to_string(),
            })
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn textos(h: &HeaderValue) -> Vec<String> {
    match h {
        HeaderValue::Text(t) => vec![t.to_string()],
        HeaderValue::TextList(l) => l.iter().map(|t| t.to_string()).collect(),
        _ => vec![],
    }
}

pub fn ler_cabecalho(bytes: &[u8]) -> Cabecalho {
    let Some(m) = MessageParser::default().parse(bytes) else { return Cabecalho::default() };
    let mut refs = textos(m.references());
    refs.extend(textos(m.in_reply_to()));
    refs.dedup();
    let anexo = m
        .content_type()
        .map(|t| t.ctype().eq_ignore_ascii_case("multipart") && t.subtype().is_some_and(|s| s.eq_ignore_ascii_case("mixed")))
        .unwrap_or(false);
    Cabecalho {
        message_id: m.message_id().map(String::from),
        referencias: refs.iter().map(|r| format!("<{r}>")).collect::<Vec<_>>().join(" "),
        de: enderecos(m.from()),
        para: enderecos(m.to()),
        cc: enderecos(m.cc()),
        responder_para: enderecos(m.reply_to()),
        assunto: m.subject().unwrap_or("").to_string(),
        data: m.date().map(|d| d.to_timestamp()).unwrap_or(0),
        anexo,
    }
}

pub struct Novo {
    pub uid: u32,
    pub cab: Cabecalho,
    pub lida: bool,
    pub estrela: bool,
    pub respondida: bool,
    pub tamanho: u32,
    pub data_servidor: i64,
}

pub fn gravar_novas(c: &Connection, pasta: i64, novas: &[Novo]) -> rusqlite::Result<usize> {
    let tx = c.unchecked_transaction()?;
    let mut n = 0;
    for m in novas {
        let data = if m.cab.data > 0 { m.cab.data } else { m.data_servidor };
        n += tx.execute(
            "INSERT OR IGNORE INTO mail_msgs (pasta, uid, message_id, referencias, de, para, cc, responder_para, assunto, data, lida, estrela, respondida, anexo, tamanho)
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
            params![pasta, m.uid, m.cab.message_id, m.cab.referencias, m.cab.de, m.cab.para, m.cab.cc, m.cab.responder_para, m.cab.assunto, data, m.lida, m.estrela, m.respondida, m.cab.anexo, m.tamanho],
        )?;
    }
    tx.commit()?;
    Ok(n)
}

/// Põe as marcas que o servidor mandou e tira as mensagens que sumiram de lá.
/// Só olha as que já estavam aqui (uid entre `desde_uid` e `ate_uid`): as que acabaram de chegar ficam.
pub fn conferir_marcas(c: &Connection, pasta: i64, desde_uid: u32, ate_uid: u32, vistas: &[(u32, bool, bool, bool)]) -> rusqlite::Result<()> {
    let tx = c.unchecked_transaction()?;
    for (uid, lida, estrela, resp) in vistas {
        tx.execute("UPDATE mail_msgs SET lida=?3, estrela=?4, respondida=?5 WHERE pasta=?1 AND uid=?2", params![pasta, uid, lida, estrela, resp])?;
    }
    let uids: std::collections::HashSet<u32> = vistas.iter().map(|v| v.0).collect();
    let mut q = tx.prepare("SELECT id, uid FROM mail_msgs WHERE pasta = ?1 AND uid >= ?2 AND uid <= ?3")?;
    let locais: Vec<(i64, u32)> = q.query_map(params![pasta, desde_uid, ate_uid], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    drop(q);
    for (id, uid) in locais {
        if !uids.contains(&uid) {
            tx.execute("DELETE FROM mail_msgs WHERE id = ?1", [id])?;
        }
    }
    tx.commit()
}

pub fn lista(c: &Connection, pasta: i64, busca: &str, limite: u32) -> rusqlite::Result<Vec<Resumo>> {
    let termo = format!("%{}%", busca.trim().replace('%', "").replace('_', ""));
    let mut q = c.prepare(
        "SELECT id, pasta, de, para, assunto, data, lida, estrela, respondida, anexo FROM mail_msgs
         WHERE pasta = ?1 AND (?2 = '%%' OR de LIKE ?2 OR para LIKE ?2 OR assunto LIKE ?2)
         ORDER BY data DESC, uid DESC LIMIT ?3",
    )?;
    let v = q
        .query_map(params![pasta, termo, limite], |r| {
            Ok(Resumo { id: r.get(0)?, pasta: r.get(1)?, de: r.get(2)?, para: r.get(3)?, assunto: r.get(4)?, data: r.get(5)?, lida: r.get(6)?, estrela: r.get(7)?, respondida: r.get(8)?, anexo: r.get(9)? })
        })?
        .collect();
    v
}

/// Onde a mensagem está: (conta, pasta id, nome da pasta, uid).
pub fn local(c: &Connection, id: i64) -> Result<(i64, i64, String, u32), String> {
    c.query_row(
        "SELECT p.conta, p.id, p.nome, m.uid FROM mail_msgs m JOIN mail_pastas p ON p.id = m.pasta WHERE m.id = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )
    .optional()
    .map_err(|e| e.to_string())?
    .ok_or_else(|| "essa mensagem não existe mais".into())
}

pub fn bruto(c: &Connection, id: i64) -> rusqlite::Result<Option<Vec<u8>>> {
    c.query_row("SELECT bruto FROM mail_msgs WHERE id = ?1", [id], |r| r.get(0)).optional().map(|x| x.flatten())
}

pub fn gravar_bruto(c: &Connection, id: i64, bytes: &[u8]) -> rusqlite::Result<()> {
    c.execute("UPDATE mail_msgs SET bruto = ?2 WHERE id = ?1", params![id, bytes])?;
    Ok(())
}

pub fn marcar_local(c: &Connection, ids: &[i64], campo: &str, valor: bool) -> Result<(), String> {
    let col = match campo {
        "lida" => "lida",
        "estrela" => "estrela",
        "respondida" => "respondida",
        _ => return Err("marca desconhecida".into()),
    };
    for id in ids {
        c.execute(&format!("UPDATE mail_msgs SET {col} = ?2 WHERE id = ?1"), params![id, valor]).map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn apagar_local(c: &Connection, ids: &[i64]) -> rusqlite::Result<()> {
    for id in ids {
        c.execute("DELETE FROM mail_msgs WHERE id = ?1", [id])?;
    }
    Ok(())
}
// ---------- ler a mensagem inteira ----------

fn mime_de(p: &mail_parser::MessagePart) -> String {
    p.content_type().map(|t| match t.subtype() { Some(s) => format!("{}/{}", t.ctype(), s), None => t.ctype().to_string() }).unwrap_or_else(|| "application/octet-stream".into())
}

pub fn abrir(id: i64, conta: i64, pasta: i64, estrela: bool, bytes: &[u8]) -> Aberta {
    use base64::Engine;
    let cab = ler_cabecalho(bytes);
    let m = MessageParser::default().parse(bytes);
    // a biblioteca inventa um HTML para mensagem só de texto: aqui só vale HTML de verdade
    let tem_html = m.as_ref().and_then(|m| m.html_part(0)).is_some_and(|p| p.content_type().is_some_and(|t| t.subtype().is_some_and(|s| s.eq_ignore_ascii_case("html"))));
    let mut html = if tem_html { m.as_ref().and_then(|m| m.body_html(0).map(|h| h.to_string())) } else { None };
    let texto = m.as_ref().and_then(|m| m.body_text(0).map(|t| t.to_string())).unwrap_or_default();
    let mut anexos = vec![];
    if let Some(m) = &m {
        for (i, p) in m.attachments().enumerate() {
            let tipo = mime_de(p);
            // imagens dentro do texto (cid:) viram data: — não saem da mensagem
            if let (Some(cid), Some(h)) = (p.content_id(), html.as_mut()) {
                let chave = format!("cid:{}", cid.trim_matches(['<', '>']));
                if h.contains(&chave) {
                    let dados = base64::engine::general_purpose::STANDARD.encode(p.contents());
                    *h = h.replace(&chave, &format!("data:{tipo};base64,{dados}"));
                    if p.attachment_name().is_none() {
                        continue;
                    }
                }
            }
            let nome = p.attachment_name().map(String::from).unwrap_or_else(|| format!("anexo-{}", i + 1));
            anexos.push(AnexoInfo { indice: i, nome, tipo, tamanho: p.contents().len() });
        }
    }
    Aberta { id, conta, pasta, de: cab.de, para: cab.para, cc: cab.cc, responder_para: cab.responder_para, assunto: cab.assunto, data: cab.data, estrela, html, texto, anexos }
}

pub fn anexo(bytes: &[u8], indice: usize) -> Option<Vec<u8>> {
    let m = MessageParser::default().parse(bytes)?;
    m.attachment(indice).map(|p| p.contents().to_vec())
}

// ---------- rede: IMAP ----------

pub trait Fluxo: Read + Write + Send {}
impl<T: Read + Write + Send> Fluxo for T {}
pub type Sessao = imap::Session<Box<dyn Fluxo>>;

fn eh_local(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

#[allow(deprecated)]
fn tls() -> Arc<rustls::ClientConfig> {
    let raizes = rustls::RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.to_vec() };
    Arc::new(
        rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
            .with_safe_default_protocol_versions()
            .expect("tls")
            .with_root_certificates(raizes)
            .with_no_client_auth(),
    )
}

fn conectar_tcp(host: &str, porta: u16) -> Result<TcpStream, String> {
    let addr = (host, porta)
        .to_socket_addrs()
        .map_err(|_| format!("não achei o servidor {host}; confira o nome e a internet"))?
        .next()
        .ok_or_else(|| format!("não achei o servidor {host}"))?;
    let tcp = TcpStream::connect_timeout(&addr, Duration::from_secs(15)).map_err(|_| format!("o servidor {host}:{porta} não respondeu"))?;
    let _ = tcp.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = tcp.set_write_timeout(Some(Duration::from_secs(60)));
    Ok(tcp)
}

pub fn conectar(k: &Conta, senha: &str) -> Result<Sessao, String> {
    let tcp = conectar_tcp(&k.imap_host, k.imap_porta)?;
    let fluxo: Box<dyn Fluxo> = match k.imap_seguranca.as_str() {
        "nenhuma" if eh_local(&k.imap_host) => Box::new(tcp),
        "nenhuma" => return Err("sem criptografia só vale no próprio computador; use TLS (porta 993)".into()),
        _ => {
            let nome = rustls::pki_types::ServerName::try_from(k.imap_host.clone()).map_err(|_| "nome de servidor inválido".to_string())?;
            let con = rustls::ClientConnection::new(tls(), nome).map_err(|e| e.to_string())?;
            Box::new(rustls::StreamOwned::new(con, tcp))
        }
    };
    let mut cliente = imap::Client::new(fluxo);
    cliente.read_greeting().map_err(|e| format!("o servidor de entrada não aceitou a conexão: {e}"))?;
    cliente.login(&k.usuario, senha).map_err(|(e, _)| match e {
        imap::Error::No(_) | imap::Error::Bad(_) => "usuário ou senha recusados. Se o provedor pede, use uma senha de app".to_string(),
        outro => format!("não consegui entrar: {outro}"),
    })
}

pub fn listar_pastas(s: &mut Sessao) -> Result<Vec<(String, Option<&'static str>)>, String> {
    let nomes = s.list(Some(""), Some("*")).map_err(|e| e.to_string())?;
    let mut v = vec![];
    for n in nomes.iter() {
        let attrs: Vec<String> = n
            .attributes()
            .iter()
            .map(|a| match a {
                imap::types::NameAttribute::NoSelect => "\\noselect".to_string(),
                imap::types::NameAttribute::Custom(c) => c.to_string(),
                _ => String::new(),
            })
            .collect();
        if attrs.iter().any(|a| a.eq_ignore_ascii_case("\\noselect") || a.eq_ignore_ascii_case("\\nonexistent")) {
            continue;
        }
        v.push((n.name().to_string(), papel_da_pasta(n.name(), &attrs, n.delimiter())));
    }
    Ok(v)
}

fn marcas(f: &[imap::types::Flag]) -> (bool, bool, bool) {
    use imap::types::Flag;
    (f.contains(&Flag::Seen), f.contains(&Flag::Flagged), f.contains(&Flag::Answered))
}

fn travado<T>(_: T) -> String {
    "o banco travou; feche e abra o Open Office".into()
}

/// Traz o que é novo numa pasta e confere as marcas do que já estava aqui.
pub fn sincronizar_pasta(c: &std::sync::Mutex<Connection>, s: &mut Sessao, pasta: i64, nome: &str) -> Result<usize, String> {
    let caixa = s.select(nome).map_err(|e| format!("não consegui abrir a pasta {}: {e}", decodificar_utf7(nome)))?;
    let (validade, mut maior, menor): (Option<i64>, Option<u32>, Option<u32>) = {
        let b = c.lock().map_err(travado)?;
        let v = b.query_row("SELECT uidvalidity FROM mail_pastas WHERE id = ?1", [pasta], |r| r.get(0)).map_err(|e| e.to_string())?;
        let (mx, mn) = b.query_row("SELECT MAX(uid), MIN(uid) FROM mail_msgs WHERE pasta = ?1", [pasta], |r| Ok((r.get(0)?, r.get(1)?))).map_err(|e| e.to_string())?;
        (v, mx, mn)
    };
    let mut menor = menor;
    if let Some(v) = caixa.uid_validity {
        let b = c.lock().map_err(travado)?;
        if validade.is_some_and(|x| x != v as i64) {
            b.execute("DELETE FROM mail_msgs WHERE pasta = ?1", [pasta]).map_err(|e| e.to_string())?;
            maior = None;
            menor = None;
        }
        b.execute("UPDATE mail_pastas SET uidvalidity = ?2 WHERE id = ?1", params![pasta, v]).map_err(|e| e.to_string())?;
    }
    if caixa.exists == 0 {
        c.lock().map_err(travado)?.execute("DELETE FROM mail_msgs WHERE pasta = ?1", [pasta]).map_err(|e| e.to_string())?;
        return Ok(0);
    }
    const PEDIDO: &str = "(UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER])";
    let chegou = match maior {
        Some(mx) => s.uid_fetch(format!("{}:*", mx + 1), PEDIDO),
        None => s.fetch(format!("{}:*", caixa.exists.saturating_sub(PRIMEIRA_CARGA - 1).max(1)), PEDIDO),
    }
    .map_err(|e| e.to_string())?;
    let novas: Vec<Novo> = chegou
        .iter()
        .filter_map(|f| {
            let uid = f.uid?;
            if maior.is_some_and(|mx| uid <= mx) {
                return None;
            }
            let (lida, estrela, respondida) = marcas(f.flags());
            Some(Novo { uid, cab: ler_cabecalho(f.header().unwrap_or(&[])), lida, estrela, respondida, tamanho: f.size.unwrap_or(0), data_servidor: f.internal_date().map(|d| d.timestamp()).unwrap_or(0) })
        })
        .collect();
    let n = gravar_novas(&*c.lock().map_err(travado)?, pasta, &novas).map_err(|e| e.to_string())?;
    if let (Some(mx), Some(mn)) = (maior, menor) {
        let vistas = s.uid_fetch(format!("{mn}:{mx}"), "(UID FLAGS)").map_err(|e| e.to_string())?;
        let v: Vec<(u32, bool, bool, bool)> = vistas.iter().filter_map(|f| { let (a, b, d) = marcas(f.flags()); Some((f.uid?, a, b, d)) }).collect();
        conferir_marcas(&*c.lock().map_err(travado)?, pasta, mn, mx, &v).map_err(|e| e.to_string())?;
    }
    Ok(n)
}

pub fn baixar(s: &mut Sessao, nome: &str, uid: u32, marcar_lida: bool) -> Result<Vec<u8>, String> {
    s.select(nome).map_err(|e| e.to_string())?;
    let r = s.uid_fetch(uid.to_string(), "BODY.PEEK[]").map_err(|e| e.to_string())?;
    let corpo = r.iter().find_map(|f| f.body().map(|b| b.to_vec())).ok_or("a mensagem não está mais no servidor")?;
    if marcar_lida {
        let _ = s.uid_store(uid.to_string(), "+FLAGS.SILENT (\\Seen)");
    }
    Ok(corpo)
}

pub fn marcar_servidor(s: &mut Sessao, nome: &str, uids: &[u32], flag: &str, valor: bool) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    s.select(nome).map_err(|e| e.to_string())?;
    let lista = uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
    s.uid_store(lista, format!("{}FLAGS.SILENT ({flag})", if valor { "+" } else { "-" })).map_err(|e| e.to_string())?;
    Ok(())
}

/// Move para outra pasta (ou apaga de vez, com destino None) no servidor.
pub fn mover_servidor(s: &mut Sessao, nome: &str, uids: &[u32], destino: Option<&str>) -> Result<(), String> {
    if uids.is_empty() {
        return Ok(());
    }
    s.select(nome).map_err(|e| e.to_string())?;
    let lista = uids.iter().map(|u| u.to_string()).collect::<Vec<_>>().join(",");
    if let Some(d) = destino {
        if s.uid_mv(&lista, d).is_ok() {
            return Ok(());
        }
        s.uid_copy(&lista, d).map_err(|e| e.to_string())?;
    }
    s.uid_store(&lista, "+FLAGS.SILENT (\\Deleted)").map_err(|e| e.to_string())?;
    s.expunge().map_err(|e| e.to_string())?;
    Ok(())
}
// ---------- rede: enviar ----------

fn mime_por_nome(nome: &str) -> &'static str {
    match nome.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str() {
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "txt" => "text/plain",
        "csv" => "text/csv",
        "zip" => "application/zip",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "ics" => "text/calendar",
        _ => "application/octet-stream",
    }
}

fn caixas(s: &str) -> Result<Vec<lettre::message::Mailbox>, String> {
    s.split([',', ';'])
        .map(str::trim)
        .filter(|x| !x.is_empty())
        .map(|x| x.parse::<lettre::message::Mailbox>().map_err(|_| format!("endereço inválido: {x}")))
        .collect()
}

/// Monta a mensagem pronta para mandar. `resposta`: (Message-ID original, referências dela).
pub fn montar(k: &Conta, r: &Rascunho, resposta: Option<(String, String)>) -> Result<lettre::Message, String> {
    use lettre::message::{header::ContentType, Attachment, MultiPart, SinglePart};
    let nome = if k.nome.trim().is_empty() { None } else { Some(k.nome.trim().to_string()) };
    let de = lettre::message::Mailbox::new(nome, k.email.trim().parse().map_err(|_| "o e-mail da conta é inválido".to_string())?);
    let mut b = lettre::Message::builder().from(de).subject(r.assunto.trim());
    let para = caixas(&r.para)?;
    let cc = caixas(&r.cc)?;
    let cco = caixas(&r.cco)?;
    if para.is_empty() && cc.is_empty() && cco.is_empty() {
        return Err("diga para quem vai a mensagem".into());
    }
    for x in para {
        b = b.to(x);
    }
    for x in cc {
        b = b.cc(x);
    }
    for x in cco {
        b = b.bcc(x);
    }
    if let Some((mid, refs)) = resposta {
        let mid = format!("<{}>", mid.trim_matches(['<', '>']));
        b = b.in_reply_to(mid.clone()).references(format!("{refs} {mid}").trim().to_string());
    }
    let texto = SinglePart::plain(r.texto.clone());
    let msg = if r.anexos.is_empty() {
        b.singlepart(texto)
    } else {
        let mut mp = MultiPart::mixed().singlepart(texto);
        for caminho in &r.anexos {
            let p = Path::new(caminho);
            let nome = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "anexo".into());
            let dados = std::fs::read(p).map_err(|_| format!("não consegui ler o anexo {nome}"))?;
            mp = mp.singlepart(Attachment::new(nome.clone()).body(dados, ContentType::parse(mime_por_nome(&nome)).expect("mime")));
        }
        b.multipart(mp)
    };
    msg.map_err(|e| e.to_string())
}

fn transporte(k: &Conta, senha: &str, espera: u64) -> Result<lettre::SmtpTransport, String> {
    use lettre::transport::smtp::authentication::Credentials;
    use lettre::SmtpTransport;
    let b = match k.smtp_seguranca.as_str() {
        "nenhuma" if eh_local(&k.smtp_host) => SmtpTransport::builder_dangerous(&k.smtp_host),
        "nenhuma" => return Err("sem criptografia só vale no próprio computador; use TLS ou STARTTLS".into()),
        "starttls" => SmtpTransport::starttls_relay(&k.smtp_host).map_err(|e| e.to_string())?,
        _ => SmtpTransport::relay(&k.smtp_host).map_err(|e| e.to_string())?,
    };
    Ok(b.port(k.smtp_porta).credentials(Credentials::new(k.usuario.clone(), senha.to_string())).timeout(Some(Duration::from_secs(espera))).build())
}

pub fn enviar_smtp(k: &Conta, senha: &str, msg: &lettre::Message) -> Result<(), String> {
    use lettre::Transport;
    transporte(k, senha, 60)?.send(msg).map_err(|e| {
        let s = e.to_string();
        if s.to_lowercase().contains("auth") || s.contains("535") {
            "o servidor de saída recusou usuário ou senha".to_string()
        } else {
            format!("não consegui mandar: {s}")
        }
    })?;
    Ok(())
}

pub fn testar_smtp(k: &Conta, senha: &str) -> Result<(), String> {
    match transporte(k, senha, 20)?.test_connection() {
        Ok(true) => Ok(()),
        _ => Err(format!("não consegui falar com o servidor de saída {}:{}", k.smtp_host, k.smtp_porta)),
    }
}

/// Alguns provedores já guardam o que sai; nos outros a cópia vai para Enviados.
pub fn guarda_enviados_sozinho(k: &Conta) -> bool {
    ["gmail.com", "office365.com", "outlook.com"].iter().any(|d| k.smtp_host.ends_with(d))
}

#[cfg(test)]
mod testes {
    use super::*;

    fn banco() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }

    #[test]
    fn utf7_das_pastas() {
        assert_eq!(decodificar_utf7("Itens Exclu&AO0-dos"), "Itens Excluídos");
        assert_eq!(decodificar_utf7("A &- B"), "A & B");
        assert_eq!(decodificar_utf7("INBOX"), "INBOX");
        assert_eq!(papel_da_pasta("[Gmail]/E-mails enviados", &["\\Sent".into()], Some("/")), Some("enviados"));
        assert_eq!(papel_da_pasta("INBOX.Lixeira", &[], Some(".")), Some("lixeira"));
        assert_eq!(papel_da_pasta("Projetos", &[], Some("/")), None);
    }

    #[test]
    fn sugere_servidores() {
        let k = sugerir("ana@gmail.com");
        assert_eq!((k.imap_host.as_str(), k.smtp_porta), ("imap.gmail.com", 465));
        assert_eq!(sugerir("eu@empresa.com.br").imap_host, "imap.empresa.com.br");
    }

    pub const MSG: &[u8] = b"From: Bia Souza <bia@exemplo.com>\r\nTo: ana@exemplo.com\r\nSubject: =?UTF-8?Q?Relat=C3=B3rio?=\r\nDate: Tue, 15 Dec 2026 10:00:00 -0300\r\nMessage-ID: <abc@exemplo.com>\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=\"x\"\r\n\r\n--x\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nOl\xc3\xa1!\r\n--x\r\nContent-Type: text/csv; name=\"dados.csv\"\r\nContent-Disposition: attachment; filename=\"dados.csv\"\r\n\r\na,b\r\n1,2\r\n--x--\r\n";

    #[test]
    fn le_cabecalho_e_anexo() {
        let h = ler_cabecalho(MSG);
        assert_eq!(h.de, "Bia Souza <bia@exemplo.com>");
        assert_eq!(h.assunto, "Relatório");
        assert!(h.anexo);
        assert_eq!(h.message_id.as_deref(), Some("abc@exemplo.com"));
        let a = abrir(1, 1, 1, false, MSG);
        assert_eq!(a.texto.trim(), "Olá!");
        assert!(a.html.is_none());
        assert_eq!(a.anexos.len(), 1);
        assert_eq!(a.anexos[0].nome, "dados.csv");
        assert_eq!(anexo(MSG, a.anexos[0].indice).unwrap(), b"a,b\r\n1,2");
    }

    #[test]
    fn contas_pastas_e_mensagens_no_banco() {
        let c = banco();
        let mut k = sugerir("ana@exemplo.com");
        k.nome = "Ana".into();
        let id = salvar_conta(&c, &k, 1).unwrap();
        assert_eq!(contas(&c).unwrap()[0].nome, "Ana");
        gravar_pastas(&c, id, &[("INBOX".into(), Some("entrada")), ("Projetos".into(), None), ("Sent".into(), Some("enviados"))]).unwrap();
        let ps = pastas(&c, id).unwrap();
        assert_eq!(ps.iter().map(|p| p.titulo.as_str()).collect::<Vec<_>>(), vec!["Caixa de entrada", "Enviados", "Projetos"]);
        let entrada = ps[0].id;
        let novo = |uid, lida| Novo { uid, cab: ler_cabecalho(MSG), lida, estrela: false, respondida: false, tamanho: 10, data_servidor: 0 };
        assert_eq!(gravar_novas(&c, entrada, &[novo(5, false), novo(6, true)]).unwrap(), 2);
        assert_eq!(pastas(&c, id).unwrap()[0].nao_lidas, 1);
        assert_eq!(lista(&c, entrada, "relat", 50).unwrap().len(), 2);
        assert_eq!(lista(&c, entrada, "nada disso", 50).unwrap().len(), 0);
        // a 7 acabou de chegar: a conferência das antigas (5 e 6) não pode tirar ela
        gravar_novas(&c, entrada, &[novo(7, false)]).unwrap();
        conferir_marcas(&c, entrada, 5, 6, &[(6, false, true, false)]).unwrap();
        let l = lista(&c, entrada, "", 50).unwrap();
        assert_eq!(l.len(), 2);
        let l: Vec<_> = l.into_iter().filter(|r| r.estrela).collect();
        assert!(l[0].estrela && !l[0].lida);
        gravar_pastas(&c, id, &[("INBOX".into(), Some("entrada"))]).unwrap();
        assert_eq!(pastas(&c, id).unwrap().len(), 1);
        apagar_conta(&c, id).unwrap();
        assert!(contas(&c).unwrap().is_empty());
    }

    #[test]
    fn monta_resposta_com_anexo() {
        let dir = tempfile::tempdir().unwrap();
        let arq = dir.path().join("nota.txt");
        std::fs::write(&arq, "oi").unwrap();
        let mut k = sugerir("ana@exemplo.com");
        k.nome = "Ana".into();
        let r = Rascunho { para: "bia@exemplo.com; Caio <caio@exemplo.com>".into(), assunto: "Re: Relatório".into(), texto: "Valeu!".into(), anexos: vec![arq.to_string_lossy().into()], ..Default::default() };
        let m = montar(&k, &r, Some(("abc@exemplo.com".into(), "<x@y>".into()))).unwrap();
        let bytes = m.formatted();
        let s = String::from_utf8_lossy(&bytes);
        assert!(s.contains("In-Reply-To: <abc@exemplo.com>"));
        assert!(s.contains("nota.txt"));
        assert_eq!(ler_cabecalho(&bytes).para, "bia@exemplo.com, Caio <caio@exemplo.com>");
        assert!(montar(&k, &Rascunho::default(), None).is_err());
        assert!(montar(&k, &Rascunho { para: "isso não é e-mail".into(), ..Default::default() }, None).is_err());
    }
}