//! open-word: arquivos .docx/.md no computador, rascunhos e recentes (specs/013).
//! A conversão de formatos fica na interface; aqui só entra e sai arquivo, com segurança.
use rusqlite::{params, Connection};
use serde::Serialize;
use std::path::{Path, PathBuf};

pub const APP: &str = "open-word";
pub const MAX_RECENTES: i64 = 20;
const MAX_ARQUIVO: u64 = 200 * 1024 * 1024;

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Recente {
    pub caminho: String,
    pub titulo: String,
    pub aberto_em: i64,
}

#[derive(Serialize, Debug, Clone, PartialEq)]
pub struct Rascunho {
    pub id: String,
    pub titulo: String,
    pub alterado_em: i64,
}

pub fn ler(caminho: &Path) -> Result<Vec<u8>, String> {
    let meta = std::fs::metadata(caminho).map_err(|_| "esse arquivo não existe mais (foi movido ou apagado)".to_string())?;
    if meta.len() > MAX_ARQUIVO {
        return Err("o arquivo passa de 200 MB".into());
    }
    std::fs::read(caminho).map_err(|e| format!("não consegui ler o arquivo: {e}"))
}

/// Grava num temporário ao lado e troca no fim: o arquivo nunca fica pela metade.
/// Com `guardar_original`, antes da primeira troca guarda `nome (original).ext`.
pub fn gravar(caminho: &Path, bytes: &[u8], guardar_original: bool) -> Result<Option<PathBuf>, String> {
    let pasta = caminho.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let nome = caminho.file_name().and_then(|n| n.to_str()).ok_or("nome de arquivo inválido")?;
    let mut copia = None;
    if guardar_original && caminho.exists() {
        let stem = caminho.file_stem().and_then(|s| s.to_str()).unwrap_or("documento");
        let ext = caminho.extension().and_then(|s| s.to_str()).map(|e| format!(".{e}")).unwrap_or_default();
        let destino = pasta.join(format!("{stem} (original){ext}"));
        if !destino.exists() {
            std::fs::copy(caminho, &destino).map_err(|e| format!("não consegui guardar a cópia do original: {e}"))?;
            copia = Some(destino);
        }
    }
    let temp = pasta.join(format!(".{nome}.salvando"));
    std::fs::write(&temp, bytes).map_err(|e| format!("não consegui salvar (pasta sem permissão ou disco cheio?): {e}"))?;
    std::fs::rename(&temp, caminho).map_err(|e| {
        let _ = std::fs::remove_file(&temp);
        format!("não consegui trocar o arquivo (está aberto em outro programa?): {e}")
    })?;
    Ok(copia)
}

/// Grava as imagens de um .md em `pasta`, com os nomes dados (só o nome, sem caminho).
pub fn gravar_imagens(pasta: &Path, imagens: &[(String, Vec<u8>)]) -> Result<(), String> {
    std::fs::create_dir_all(pasta).map_err(|e| e.to_string())?;
    for (nome, bytes) in imagens {
        let limpo = Path::new(nome).file_name().and_then(|n| n.to_str()).ok_or("nome de imagem inválido")?;
        std::fs::write(pasta.join(limpo), bytes).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------- recentes ----------

/// Recentes de um app de arquivos (open-word, open-excel).
pub fn marcar_recente(c: &Connection, caminho: &str, titulo: &str, agora: i64) -> rusqlite::Result<()> {
    marcar_recente_de(c, APP, caminho, titulo, agora)
}

pub fn marcar_recente_de(c: &Connection, app: &str, caminho: &str, titulo: &str, agora: i64) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO arquivos_recentes (caminho, app, titulo, aberto_em) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(caminho) DO UPDATE SET titulo = excluded.titulo, aberto_em = excluded.aberto_em",
        params![caminho, app, titulo, agora],
    )?;
    c.execute(
        "DELETE FROM arquivos_recentes WHERE app = ?1 AND caminho NOT IN
         (SELECT caminho FROM arquivos_recentes WHERE app = ?1 ORDER BY aberto_em DESC LIMIT ?2)",
        params![app, MAX_RECENTES],
    )?;
    Ok(())
}

pub fn recentes(c: &Connection) -> rusqlite::Result<Vec<Recente>> {
    recentes_de(c, APP)
}

pub fn recentes_de(c: &Connection, app: &str) -> rusqlite::Result<Vec<Recente>> {
    let mut q = c.prepare("SELECT caminho, titulo, aberto_em FROM arquivos_recentes WHERE app = ?1 ORDER BY aberto_em DESC")?;
    let linhas = q.query_map([app], |r| Ok(Recente { caminho: r.get(0)?, titulo: r.get(1)?, aberto_em: r.get(2)? }))?;
    linhas.collect()
}

pub fn esquecer(c: &Connection, caminho: &str) -> rusqlite::Result<()> {
    c.execute("DELETE FROM arquivos_recentes WHERE caminho = ?1", [caminho])?;
    Ok(())
}

// ---------- rascunhos (documento novo ainda sem arquivo) ----------

/// Pasta dos rascunhos de cada app: "rascunhos" (Word) ou "rascunhos-planilhas" (Excel).
fn pasta_rascunhos(home: &Path, sub: &str) -> PathBuf {
    home.join(sub)
}

fn id_valido(id: &str) -> Result<&str, String> {
    (!id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        .then_some(id)
        .ok_or_else(|| "rascunho inválido".to_string())
}

/// Guarda o rascunho (JSON da interface, com o título em `titulo`).
pub fn guardar_rascunho(home: &Path, sub: &str, id: &str, json: &str) -> Result<(), String> {
    let id = id_valido(id)?;
    serde_json::from_str::<serde_json::Value>(json).map_err(|_| "rascunho corrompido".to_string())?;
    let pasta = pasta_rascunhos(home, sub);
    std::fs::create_dir_all(&pasta).map_err(|e| e.to_string())?;
    gravar(&pasta.join(format!("{id}.json")), json.as_bytes(), false).map(|_| ())
}

pub fn ler_rascunho(home: &Path, sub: &str, id: &str) -> Result<String, String> {
    let id = id_valido(id)?;
    std::fs::read_to_string(pasta_rascunhos(home, sub).join(format!("{id}.json"))).map_err(|_| "esse rascunho não existe mais".into())
}

pub fn apagar_rascunho(home: &Path, sub: &str, id: &str) -> Result<(), String> {
    let id = id_valido(id)?;
    let _ = std::fs::remove_file(pasta_rascunhos(home, sub).join(format!("{id}.json")));
    Ok(())
}

pub fn rascunhos(home: &Path, sub: &str) -> Vec<Rascunho> {
    let mut v: Vec<Rascunho> = std::fs::read_dir(pasta_rascunhos(home, sub))
        .map(|it| {
            it.flatten()
                .filter_map(|e| {
                    let nome = e.file_name().to_string_lossy().to_string();
                    let id = nome.strip_suffix(".json")?.to_string();
                    id_valido(&id).ok()?;
                    let texto = std::fs::read_to_string(e.path()).ok()?;
                    let j: serde_json::Value = serde_json::from_str(&texto).ok()?;
                    let alterado_em = e
                        .metadata()
                        .and_then(|m| m.modified())
                        .ok()
                        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                        .map(|d| d.as_millis() as i64)
                        .unwrap_or(0);
                    Some(Rascunho { id, titulo: j["titulo"].as_str().unwrap_or("").to_string(), alterado_em })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| b.alterado_em.cmp(&a.alterado_em));
    v
}

#[cfg(test)]
mod tests {
    use super::*;

    fn novo() -> Connection {
        let mut c = Connection::open_in_memory().unwrap();
        crate::db::preparar(&mut c).unwrap();
        c
    }

    #[test]
    fn gravar_troca_inteiro_e_guarda_o_original_uma_vez() {
        let dir = tempfile::tempdir().unwrap();
        let arq = dir.path().join("Relatório.docx");
        std::fs::write(&arq, b"de outro programa").unwrap();
        let copia = gravar(&arq, b"versao 1", true).unwrap().unwrap();
        assert_eq!(copia.file_name().unwrap().to_str().unwrap(), "Relatório (original).docx");
        assert_eq!(std::fs::read(&copia).unwrap(), b"de outro programa");
        assert!(gravar(&arq, b"versao 2", true).unwrap().is_none(), "a cópia só é feita uma vez");
        assert_eq!(std::fs::read(&copia).unwrap(), b"de outro programa");
        assert_eq!(std::fs::read(&arq).unwrap(), b"versao 2");
        assert!(!dir.path().join(".Relatório.docx.salvando").exists(), "não sobra temporário");
        assert!(gravar(&dir.path().join("novo.md"), b"# oi", true).unwrap().is_none(), "arquivo novo não tem original");
    }

    #[test]
    fn ler_arquivo_que_sumiu_explica() {
        assert!(ler(Path::new("Z:/nao/existe.docx")).unwrap_err().contains("não existe mais"));
    }

    #[test]
    fn imagens_do_md_nao_escapam_da_pasta() {
        let dir = tempfile::tempdir().unwrap();
        let pasta = dir.path().join("texto_imagens");
        gravar_imagens(&pasta, &[("../../fora.png".into(), b"x".to_vec()), ("a.png".into(), b"y".to_vec())]).unwrap();
        assert!(pasta.join("fora.png").exists() && pasta.join("a.png").exists());
        assert!(!dir.path().join("fora.png").exists());
    }

    #[test]
    fn recentes_guardam_os_20_ultimos_e_entram_no_launcher() {
        let c = novo();
        for i in 0..25 {
            marcar_recente(&c, &format!("C:/docs/{i}.docx"), &format!("Doc {i}"), i).unwrap();
        }
        let r = recentes(&c).unwrap();
        assert_eq!(r.len() as i64, MAX_RECENTES);
        assert_eq!(r[0].titulo, "Doc 24");
        marcar_recente(&c, "C:/docs/3.docx", "Doc 3 de novo", 100).unwrap();
        assert_eq!(recentes(&c).unwrap()[0].titulo, "Doc 3 de novo");
        esquecer(&c, "C:/docs/3.docx").unwrap();
        assert_ne!(recentes(&c).unwrap()[0].caminho, "C:/docs/3.docx");
        let l = crate::launcher::recentes(&c).unwrap();
        assert_eq!((l[0].app.as_str(), l[0].caminho.as_deref()), (APP, Some("C:/docs/24.docx")));
    }

    #[test]
    fn rascunhos_guardam_listam_e_apagam() {
        let home = tempfile::tempdir().unwrap();
        guardar_rascunho(home.path(), "rascunhos", "r-1", r#"{"titulo":"Carta","doc":{}}"#).unwrap();
        assert_eq!(rascunhos(home.path(), "rascunhos").iter().map(|r| r.titulo.as_str()).collect::<Vec<_>>(), ["Carta"]);
        assert!(ler_rascunho(home.path(), "rascunhos", "r-1").unwrap().contains("Carta"));
        assert!(guardar_rascunho(home.path(), "rascunhos", "../fora", "{}").is_err());
        assert!(guardar_rascunho(home.path(), "rascunhos", "r-2", "não é json").is_err());
        apagar_rascunho(home.path(), "rascunhos", "r-1").unwrap();
        assert!(rascunhos(home.path(), "rascunhos").is_empty());
    }
}