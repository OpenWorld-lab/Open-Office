//! Comandos do open-excel (specs/014): a planilha aberta fica aqui no núcleo; a tela pede o que precisa ver.
use crate::calc::arquivo::{self, Aberto};
use crate::calc::formula::Eixo;
use crate::calc::pasta::{Dados, Estilo, Grafico, Janela, Mudanca, Pasta, Regra};
use crate::{agora, word, Estado};
use base64::Engine;
use serde::Serialize;
use std::path::PathBuf;
use std::sync::Mutex;

pub const APP: &str = "open-excel";
const RASCUNHOS: &str = "rascunhos-planilhas";

pub struct Aberta {
    pub pasta: Pasta,
    pub caminho: Option<PathBuf>,
    pub rascunho: Option<String>,
    /// Veio de outro programa: guarda o original na primeira gravação.
    pub de_fora: bool,
}

#[derive(Default)]
pub struct Excel(pub Mutex<Option<Aberta>>);

type R<T> = Result<T, String>;
type Area = (u32, u32, u32, u32);

fn com<T>(ex: &tauri::State<Excel>, f: impl FnOnce(&mut Aberta) -> R<T>) -> R<T> {
    let mut g = ex.0.lock().map_err(|_| "a planilha travou; feche e abra de novo".to_string())?;
    f(g.as_mut().ok_or("nenhuma planilha aberta")?)
}

#[derive(Serialize)]
pub struct Info {
    abas: Vec<String>,
    estilos: Vec<Estilo>,
    caminho: Option<String>,
    rascunho: Option<String>,
    avisos: Vec<String>,
}

fn info(a: &Aberta, avisos: Vec<String>) -> Info {
    Info {
        abas: a.pasta.dados.abas.iter().map(|x| x.nome.clone()).collect(),
        estilos: a.pasta.dados.estilos.clone(),
        caminho: a.caminho.as_ref().map(|c| c.display().to_string()),
        rascunho: a.rascunho.clone(),
        avisos,
    }
}

fn extensao(c: &std::path::Path) -> String {
    c.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase()
}

fn titulo(c: &std::path::Path) -> String {
    c.file_stem().and_then(|s| s.to_str()).unwrap_or("Planilha").to_string()
}

#[tauri::command]
pub fn excel_novo(ex: tauri::State<Excel>) -> R<Info> {
    let a = Aberta { pasta: Pasta::nova(), caminho: None, rascunho: Some(format!("p-{:x}", agora())), de_fora: false };
    let i = info(&a, vec![]);
    *ex.0.lock().map_err(|e| e.to_string())? = Some(a);
    Ok(i)
}

#[tauri::command]
pub async fn excel_abrir(estado: tauri::State<'_, Estado>, ex: tauri::State<'_, Excel>, caminho: PathBuf) -> R<Info> {
    let bytes = word::ler(&caminho)?;
    let ext = extensao(&caminho);
    let ab = match ext.as_str() {
        "xlsx" => arquivo::de_xlsx(&bytes)?,
        "csv" | "txt" => Aberto { dados: arquivo::de_csv(&String::from_utf8_lossy(&bytes)), fiel: true, avisos: vec![] },
        _ => return Err("o Open Excel abre arquivos .xlsx e .csv".into()),
    };
    let a = Aberta { pasta: Pasta::de_dados(ab.dados), caminho: Some(caminho.clone()), rascunho: None, de_fora: ext == "xlsx" && !ab.fiel };
    let mut avisos = ab.avisos;
    if !ab.fiel && ext == "xlsx" {
        avisos.insert(0, "Este arquivo veio de outro programa: valores, fórmulas, abas e formatação entraram. Ao salvar, o original fica guardado ao lado.".into());
    }
    let i = info(&a, avisos);
    *ex.0.lock().map_err(|e| e.to_string())? = Some(a);
    word::marcar_recente_de(&*estado.banco()?, APP, &caminho.display().to_string(), &titulo(&caminho), agora()).map_err(|e| e.to_string())?;
    Ok(i)
}

#[tauri::command]
pub fn excel_abrir_rascunho(estado: tauri::State<Estado>, ex: tauri::State<Excel>, id: String) -> R<Info> {
    let json = word::ler_rascunho(&estado.home, RASCUNHOS, &id)?;
    let v: serde_json::Value = serde_json::from_str(&json).map_err(|_| "rascunho corrompido".to_string())?;
    let dados: Dados = serde_json::from_value(v["dados"].clone()).map_err(|_| "rascunho corrompido".to_string())?;
    let a = Aberta { pasta: Pasta::de_dados(dados), caminho: None, rascunho: Some(id), de_fora: false };
    let i = info(&a, vec![]);
    *ex.0.lock().map_err(|e| e.to_string())? = Some(a);
    Ok(i)
}

#[tauri::command]
pub fn excel_rascunhos(estado: tauri::State<Estado>) -> Vec<word::Rascunho> {
    word::rascunhos(&estado.home, RASCUNHOS)
}

#[tauri::command]
pub fn excel_apagar_rascunho(estado: tauri::State<Estado>, id: String) -> R<()> {
    word::apagar_rascunho(&estado.home, RASCUNHOS, &id)
}

#[tauri::command]
pub fn excel_recentes(estado: tauri::State<Estado>) -> R<Vec<word::Recente>> {
    word::recentes_de(&*estado.banco()?, APP).map_err(|e| e.to_string())
}

fn gravar(a: &Aberta, caminho: &std::path::Path, aba_csv: usize, guardar_original: bool) -> R<Option<PathBuf>> {
    let bytes = match extensao(caminho).as_str() {
        "csv" => arquivo::para_csv(&a.pasta, aba_csv).into_bytes(),
        _ => arquivo::para_xlsx(&a.pasta)?,
    };
    word::gravar(caminho, &bytes, guardar_original)
}

/// Salva no arquivo aberto (ou no rascunho). Devolve o nome da cópia do original, se fez.
#[tauri::command]
pub async fn excel_salvar(estado: tauri::State<'_, Estado>, ex: tauri::State<'_, Excel>, aba: usize) -> R<Option<String>> {
    let home = estado.home.clone();
    com(&ex, |a| {
        if let Some(c) = a.caminho.clone() {
            let copia = gravar(a, &c, aba, a.de_fora)?;
            a.de_fora = false;
            Ok(copia.map(|p| p.display().to_string()))
        } else if let Some(id) = &a.rascunho {
            let titulo = a.pasta.dados.abas.iter().flat_map(|x| x.celulas.values()).find_map(|c| match &c.entrada {
                crate::calc::pasta::Entrada::Texto(s) if !s.trim().is_empty() => Some(s.chars().take(60).collect::<String>()),
                _ => None,
            });
            let json = serde_json::json!({ "titulo": titulo.unwrap_or_default(), "dados": a.pasta.dados });
            word::guardar_rascunho(&home, RASCUNHOS, id, &json.to_string())?;
            Ok(None)
        } else {
            Ok(None)
        }
    })
}

#[tauri::command]
pub async fn excel_salvar_como(estado: tauri::State<'_, Estado>, ex: tauri::State<'_, Excel>, caminho: PathBuf, aba: usize) -> R<Info> {
    let home = estado.home.clone();
    let i = com(&ex, |a| {
        gravar(a, &caminho, aba, false)?;
        if let Some(id) = a.rascunho.take() {
            let _ = word::apagar_rascunho(&home, RASCUNHOS, &id);
        }
        a.caminho = Some(caminho.clone());
        a.de_fora = false;
        Ok(info(a, vec![]))
    })?;
    word::marcar_recente_de(&*estado.banco()?, APP, &caminho.display().to_string(), &titulo(&caminho), agora()).map_err(|e| e.to_string())?;
    Ok(i)
}

#[tauri::command]
pub fn excel_info(ex: tauri::State<Excel>) -> R<Info> {
    com(&ex, |a| Ok(info(a, vec![])))
}

#[tauri::command]
pub fn excel_janela(ex: tauri::State<Excel>, aba: usize, area: Area) -> R<Janela> {
    com(&ex, |a| a.pasta.janela(aba, area))
}

#[tauri::command]
pub fn excel_conteudo(ex: tauri::State<Excel>, aba: usize, l: u32, c: u32) -> R<String> {
    com(&ex, |a| Ok(a.pasta.conteudo(aba, l, c)))
}

#[tauri::command]
pub fn excel_definir(ex: tauri::State<Excel>, aba: usize, l: u32, c: u32, texto: String) -> R<Vec<Estilo>> {
    com(&ex, |a| {
        a.pasta.definir(aba, l, c, &texto)?;
        Ok(a.pasta.dados.estilos.clone())
    })
}

#[tauri::command]
pub fn excel_limpar(ex: tauri::State<Excel>, aba: usize, area: Area) -> R<()> {
    com(&ex, |a| a.pasta.limpar(aba, area))
}

#[tauri::command]
pub fn excel_formatar(ex: tauri::State<Excel>, aba: usize, area: Area, mudanca: Mudanca) -> R<Vec<Estilo>> {
    com(&ex, |a| {
        a.pasta.formatar(aba, area, &mudanca)?;
        Ok(a.pasta.dados.estilos.clone())
    })
}

#[tauri::command]
pub fn excel_classificar(ex: tauri::State<Excel>, aba: usize, area: Area, coluna: u32, crescente: bool) -> R<(Area, bool)> {
    com(&ex, |a| {
        // uma célula só: classifica o bloco de dados em volta dela
        let area = if area.0 == area.2 && area.1 == area.3 { a.pasta.regiao(aba, area.0, area.1)? } else { area };
        let cab = a.pasta.classificar(aba, area, coluna, crescente)?;
        Ok((area, cab))
    })
}

#[tauri::command]
pub fn excel_regras(ex: tauri::State<Excel>, aba: usize) -> R<Vec<Regra>> {
    com(&ex, |a| Ok(a.pasta.dados.abas.get(aba).map(|x| x.regras.clone()).unwrap_or_default()))
}

#[tauri::command]
pub fn excel_regras_definir(ex: tauri::State<Excel>, aba: usize, regras: Vec<Regra>) -> R<()> {
    com(&ex, |a| a.pasta.definir_regras(aba, regras))
}

#[tauri::command]
pub fn excel_congelar(ex: tauri::State<Excel>, aba: usize, linhas: u32, colunas: u32) -> R<()> {
    com(&ex, |a| a.pasta.congelar(aba, linhas, colunas))
}

#[tauri::command]
pub fn excel_filtrar(ex: tauri::State<Excel>, aba: usize, area: Option<Area>) -> R<Option<Area>> {
    com(&ex, |a| {
        // uma célula só: o filtro vale para o bloco de dados em volta dela
        let area = match area {
            Some(x) if x.0 == x.2 && x.1 == x.3 => Some(a.pasta.regiao(aba, x.0, x.1)?),
            outra => outra,
        };
        if let Some(x) = area { if x.0 == x.2 { return Err("Selecione um bloco com títulos e pelo menos uma linha de dados.".into()) } }
        a.pasta.filtrar(aba, area)?;
        Ok(area)
    })
}

#[tauri::command]
pub fn excel_valores_filtro(ex: tauri::State<Excel>, aba: usize, c: u32) -> R<Vec<String>> {
    com(&ex, |a| a.pasta.valores_filtro(aba, c))
}

#[tauri::command]
pub fn excel_filtrar_coluna(ex: tauri::State<Excel>, aba: usize, c: u32, valores: Option<Vec<String>>) -> R<()> {
    com(&ex, |a| a.pasta.filtrar_coluna(aba, c, valores))
}

#[tauri::command]
pub fn excel_altura(ex: tauri::State<Excel>, aba: usize, l: u32, px: f64) -> R<()> {
    com(&ex, |a| a.pasta.altura(aba, l, px))
}

#[tauri::command]
pub fn excel_mesclar(ex: tauri::State<Excel>, aba: usize, area: Area) -> R<(bool, bool)> {
    com(&ex, |a| a.pasta.mesclar(aba, area))
}

#[tauri::command]
pub fn excel_largura(ex: tauri::State<Excel>, aba: usize, c: u32, px: f64) -> R<()> {
    com(&ex, |a| a.pasta.largura(aba, c, px))
}

#[tauri::command]
pub fn excel_copiar(ex: tauri::State<Excel>, aba: usize, area: Area) -> R<String> {
    com(&ex, |a| a.pasta.copiar(aba, area))
}

#[tauri::command]
pub fn excel_colar(ex: tauri::State<Excel>, aba: usize, l: u32, c: u32, texto: String, recortar: Option<(usize, Area)>) -> R<(u32, u32)> {
    com(&ex, |a| a.pasta.colar(aba, l, c, &texto, recortar))
}

#[tauri::command]
pub fn excel_linhas_colunas(ex: tauri::State<Excel>, aba: usize, coluna: bool, em: u32, qtd: i64) -> R<()> {
    com(&ex, |a| a.pasta.mudar_linhas_colunas(aba, if coluna { Eixo::Coluna } else { Eixo::Linha }, em, qtd))
}

#[tauri::command]
pub fn excel_aba_nova(ex: tauri::State<Excel>) -> R<usize> {
    com(&ex, |a| Ok(a.pasta.nova_aba()))
}

#[tauri::command]
pub fn excel_aba_renomear(ex: tauri::State<Excel>, aba: usize, nome: String) -> R<()> {
    com(&ex, |a| a.pasta.renomear_aba(aba, &nome))
}

#[tauri::command]
pub fn excel_aba_apagar(ex: tauri::State<Excel>, aba: usize) -> R<()> {
    com(&ex, |a| a.pasta.apagar_aba(aba))
}

#[tauri::command]
pub fn excel_desfazer(ex: tauri::State<Excel>, refazer: bool) -> R<bool> {
    com(&ex, |a| Ok(if refazer { a.pasta.refazer() } else { a.pasta.desfazer() }))
}

#[tauri::command]
pub fn excel_autosoma(ex: tauri::State<Excel>, aba: usize, l: u32, c: u32) -> R<String> {
    com(&ex, |a| Ok(a.pasta.autosoma(aba, l, c)))
}

#[derive(Serialize)]
pub struct GraficoTela {
    grafico: Grafico,
    rotulos: Vec<String>,
    series: Vec<(String, Vec<f64>)>,
}

#[tauri::command]
pub fn excel_graficos(ex: tauri::State<Excel>, aba: usize) -> R<Vec<GraficoTela>> {
    com(&ex, |a| {
        let Some(x) = a.pasta.dados.abas.get(aba) else { return Ok(vec![]) };
        Ok(x.graficos.iter().map(|g| {
            let (rotulos, series) = a.pasta.series(aba, g);
            GraficoTela { grafico: g.clone(), rotulos, series }
        }).collect())
    })
}

#[tauri::command]
pub fn excel_grafico_criar(ex: tauri::State<Excel>, aba: usize, intervalo: String, tipo: String, x: f64, y: f64) -> R<u32> {
    com(&ex, |a| a.pasta.criar_grafico(aba, &intervalo, &tipo, x, y))
}

#[tauri::command]
pub fn excel_grafico_mudar(ex: tauri::State<Excel>, aba: usize, grafico: Grafico) -> R<()> {
    com(&ex, |a| a.pasta.mudar_grafico(aba, grafico))
}

#[tauri::command]
pub fn excel_grafico_apagar(ex: tauri::State<Excel>, aba: usize, id: u32) -> R<()> {
    com(&ex, |a| a.pasta.apagar_grafico(aba, id))
}

/// Só para o teste de ponta a ponta: o .xlsx em base64, sem passar pela janela de salvar.
#[tauri::command]
pub fn excel_xlsx_base64(ex: tauri::State<Excel>) -> R<String> {
    com(&ex, |a| Ok(base64::engine::general_purpose::STANDARD.encode(arquivo::para_xlsx(&a.pasta)?)))
}