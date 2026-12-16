//! .xlsx (gravar com rust_xlsxwriter, ler com umya-spreadsheet) e .csv.
use super::endereco::{MAX_COLUNAS, MAX_LINHAS};
use super::funcoes::Valor;
use super::pasta::*;
use rust_xlsxwriter::{
    Chart, ChartType, Color, ConditionalFormatCell, ConditionalFormatCellRule, ConditionalFormatDuplicate, ConditionalFormatText, ConditionalFormatTextRule, Format, FormatAlign, FormatBorder,
    FormatUnderline, Workbook,
};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Cursor, Read, Write};

/// Parte do .xlsx com a planilha inteira do Open Excel (para reabrir sem perder nada).
pub const PARTE: &str = "openoffice/planilha.json";

/// Onde estão os dados de um gráfico: rótulos e, por série, a célula do nome e os valores.
pub struct Faixas {
    pub rotulos: Option<(u32, u32, u32, u32)>,
    pub series: Vec<(Option<(u32, u32)>, (u32, u32, u32, u32))>,
}

impl Pasta {
    /// Mesma leitura de `series`, mas devolvendo intervalos (para o gráfico do .xlsx).
    pub fn faixas(&self, a: usize, g: &Grafico) -> Option<Faixas> {
        let (l1, c1, l2, c2) = ler_intervalo(&g.intervalo)?;
        let eh_texto = |l, c| matches!(self.valor(a, l, c), Valor::Texto(_));
        if l2 - l1 >= c2 - c1 {
            let cab = (c1..=c2).any(|c| eh_texto(l1, c));
            let ini = if cab && l2 > l1 { l1 + 1 } else { l1 };
            let rot = c2 > c1 && (ini..=l2).any(|l| eh_texto(l, c1));
            let primeira = if rot { c1 + 1 } else { c1 };
            Some(Faixas {
                rotulos: rot.then_some((ini, c1, l2, c1)),
                series: (primeira..=c2).map(|c| (cab.then_some((l1, c)), (ini, c, l2, c))).collect(),
            })
        } else {
            let cab = (l1..=l2).any(|l| eh_texto(l, c1));
            let ini = if cab && c2 > c1 { c1 + 1 } else { c1 };
            let rot = l2 > l1 && (ini..=c2).any(|c| eh_texto(l1, c));
            let primeira = if rot { l1 + 1 } else { l1 };
            Some(Faixas {
                rotulos: rot.then_some((l1, ini, l1, c2)),
                series: (primeira..=l2).map(|l| (cab.then_some((l, c1)), (l, ini, l, c2))).collect(),
            })
        }
    }
}

fn cor(hex: &str) -> Option<Color> {
    u32::from_str_radix(hex.trim_start_matches('#'), 16).ok().map(Color::RGB)
}

fn codigo_numero(e: &Estilo) -> &'static str {
    let c = e.casas;
    match (e.formato, c) {
        (Formato::Geral, None) => "General",
        (Formato::Geral, Some(0)) | (Formato::Numero, Some(0)) => if e.formato == Formato::Numero { "#,##0" } else { "0" },
        (Formato::Geral, Some(1)) => "0.0",
        (Formato::Geral, Some(_)) => "0.00",
        (Formato::Numero, Some(1)) => "#,##0.0",
        (Formato::Numero, _) => "#,##0.00",
        (Formato::Moeda, Some(0)) => "\"R$\" #,##0",
        (Formato::Moeda, _) => "\"R$\" #,##0.00",
        (Formato::Porcentagem, None) | (Formato::Porcentagem, Some(0)) => "0%",
        (Formato::Porcentagem, Some(1)) => "0.0%",
        (Formato::Porcentagem, Some(_)) => "0.00%",
        (Formato::Data, _) => "dd/mm/yyyy",
        (Formato::Texto, _) => "@",
    }
}

fn formato_xlsx(e: &Estilo) -> Format {
    let mut f = Format::new().set_num_format(codigo_numero(e));
    if e.negrito { f = f.set_bold(); }
    if e.italico { f = f.set_italic(); }
    if e.sublinhado { f = f.set_underline(FormatUnderline::Single); }
    if let Some(c) = e.cor.as_deref().and_then(cor) { f = f.set_font_color(c); }
    if let Some(c) = e.fundo.as_deref().and_then(cor) { f = f.set_background_color(c); }
    match e.alinhar.as_deref() {
        Some("esquerda") => f = f.set_align(FormatAlign::Left),
        Some("centro") => f = f.set_align(FormatAlign::Center),
        Some("direita") => f = f.set_align(FormatAlign::Right),
        _ => {}
    }
    if e.quebrar { f = f.set_text_wrap(); }
    if e.borda { f = f.set_border(FormatBorder::Thin); }
    f
}

fn resultado(v: &Valor) -> String {
    match v {
        Valor::Num(n) => format!("{n}"),
        Valor::Texto(s) => s.clone(),
        Valor::Bool(b) => if *b { "TRUE" } else { "FALSE" }.into(),
        Valor::Erro(e) => e.xlsx().into(),
        Valor::Vazio => String::new(),
    }
}

/// Impressão digital das folhas (para saber se o arquivo foi mexido fora do Open Excel).
fn digital(zip: &mut zip::ZipArchive<Cursor<&[u8]>>) -> Result<String, String> {
    let mut nomes: Vec<String> = zip.file_names().filter(|n| n.starts_with("xl/worksheets/sheet") || *n == "xl/sharedStrings.xml" || *n == "xl/workbook.xml").map(String::from).collect();
    nomes.sort();
    let mut h = Sha256::new();
    for n in nomes {
        let mut buf = vec![];
        zip.by_name(&n).map_err(|e| e.to_string())?.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        h.update(n.as_bytes());
        h.update(&buf);
    }
    Ok(format!("{:x}", h.finalize()))
}

pub fn para_xlsx(p: &Pasta) -> Result<Vec<u8>, String> {
    let e = |e: rust_xlsxwriter::XlsxError| e.to_string();
    let mut wb = Workbook::new();
    let formatos: HashMap<u32, Format> = p.dados.estilos.iter().enumerate().map(|(i, s)| (i as u32, formato_xlsx(s))).collect();
    for (a, aba) in p.dados.abas.iter().enumerate() {
        let ws = wb.add_worksheet();
        ws.set_name(&aba.nome).map_err(e)?;
        // blocos mesclados primeiro: a primeira célula é gravada de novo logo abaixo, com o valor e o estilo dela
        for &(l1, c1, l2, c2) in &aba.mescladas {
            ws.merge_range(l1, c1 as u16, l2, c2 as u16, "", &Format::new()).map_err(e)?;
        }
        for ((l, c), cel) in &aba.celulas {
            let (l, c16) = (*l, *c as u16);
            let f = &formatos[&cel.estilo];
            match &cel.entrada {
                Entrada::Num(n) => { ws.write_number_with_format(l, c16, *n, f).map_err(e)?; }
                Entrada::Texto(s) if s.is_empty() => { ws.write_blank(l, c16, f).map_err(e)?; }
                Entrada::Texto(s) => { ws.write_string_with_format(l, c16, s, f).map_err(e)?; }
                Entrada::Bool(b) => { ws.write_boolean_with_format(l, c16, *b, f).map_err(e)?; }
                Entrada::Formula(x) => {
                    let r = resultado(&p.valor(a, l, *c));
                    ws.write_formula_with_format(l, c16, rust_xlsxwriter::Formula::new(format!("={x}")).set_result(r), f).map_err(e)?;
                }
            }
        }
        for (c, w) in &aba.larguras {
            ws.set_column_width_pixels(*c as u16, *w as u32).map_err(e)?;
        }
        for (l, h) in &aba.alturas {
            ws.set_row_height_pixels(*l, *h as u32).map_err(e)?;
        }
        if aba.congelar != (0, 0) {
            ws.set_freeze_panes(aba.congelar.0, aba.congelar.1 as u16).map_err(e)?;
        }
        if let Some(fl) = &aba.filtro {
            let (l1, c1, l2, c2) = fl.area;
            ws.autofilter(l1, c1 as u16, l2, c2 as u16).map_err(e)?;
            ws.filter_automatic_off();
            for (c, valores) in &fl.colunas {
                let mut cond = rust_xlsxwriter::FilterCondition::new();
                for v in valores {
                    cond = if v.is_empty() { cond.add_list_blanks_filter() } else { cond.add_list_filter(v.as_str()) };
                }
                ws.filter_column(*c as u16, &cond).map_err(e)?;
            }
            for l in p.ocultas(a) {
                ws.set_row_hidden(l).map_err(e)?;
            }
        }
        for r in &aba.regras {
            let mut f = Format::new();
            if let Some(c) = r.fundo.as_deref().and_then(cor) { f = f.set_background_color(c); }
            if let Some(c) = r.cor.as_deref().and_then(cor) { f = f.set_font_color(c); }
            let (l1, c1, l2, c2) = r.area;
            let (c1, c2) = (c1 as u16, c2 as u16);
            let num = |s: &str| { let s = s.trim(); if s.contains(',') { s.replace('.', "").replace(',', ".") } else { s.to_string() }.parse::<f64>().ok() };
            match r.tipo.as_str() {
                "maior" | "menor" | "igual" | "entre" => {
                    let regra = match (r.tipo.as_str(), num(&r.a), num(&r.b)) {
                        ("maior", Some(a), _) => ConditionalFormatCellRule::GreaterThan(a),
                        ("menor", Some(a), _) => ConditionalFormatCellRule::LessThan(a),
                        ("igual", Some(a), _) => ConditionalFormatCellRule::EqualTo(a),
                        ("entre", Some(a), Some(b)) => ConditionalFormatCellRule::Between(a.min(b), a.max(b)),
                        _ => continue,
                    };
                    ws.add_conditional_format(l1, c1, l2, c2, &ConditionalFormatCell::new().set_rule(regra).set_format(f)).map_err(e)?;
                }
                "contem" if !r.a.is_empty() => {
                    ws.add_conditional_format(l1, c1, l2, c2, &ConditionalFormatText::new().set_rule(ConditionalFormatTextRule::Contains(r.a.clone())).set_format(f)).map_err(e)?;
                }
                "duplicado" => {
                    ws.add_conditional_format(l1, c1, l2, c2, &ConditionalFormatDuplicate::new().set_format(f)).map_err(e)?;
                }
                _ => {}
            }
        }
        for g in &aba.graficos {
            let Some(fx) = p.faixas(a, g) else { continue };
            let tipo = match g.tipo.as_str() { "barras" => ChartType::Bar, "linhas" => ChartType::Line, "pizza" => ChartType::Pie, _ => ChartType::Column };
            let mut ch = Chart::new(tipo);
            for (nome, (l1, c1, l2, c2)) in &fx.series {
                let s = ch.add_series();
                s.set_values((aba.nome.as_str(), *l1, *c1 as u16, *l2, *c2 as u16));
                if let Some((rl1, rc1, rl2, rc2)) = fx.rotulos {
                    s.set_categories((aba.nome.as_str(), rl1, rc1 as u16, rl2, rc2 as u16));
                }
                if let Some((nl, nc)) = nome {
                    s.set_name((aba.nome.as_str(), *nl, *nc as u16));
                }
            }
            if !g.titulo.is_empty() {
                ch.title().set_name(&g.titulo);
            }
            ch.set_width(g.largura.max(80.0) as u32).set_height(g.altura.max(60.0) as u32);
            // posição: coluna e linha onde o canto do gráfico cai
            let (mut col, mut x) = (0u32, g.x.max(0.0));
            loop {
                let w = aba.larguras.get(&col).copied().unwrap_or(LARGURA_PADRAO);
                if x < w || col >= MAX_COLUNAS - 1 { break; }
                x -= w;
                col += 1;
            }
            let lin = (g.y.max(0.0) / ALTURA_LINHA) as u32;
            let y = g.y.max(0.0) - lin as f64 * ALTURA_LINHA;
            ws.insert_chart_with_offset(lin, col as u16, &ch, x as u32, y as u32).map_err(e)?;
        }
    }
    let base = wb.save_to_buffer().map_err(e)?;
    // junta a cópia exata da planilha numa parte própria do pacote
    let mut zip = zip::ZipArchive::new(Cursor::new(base.as_slice())).map_err(|e| e.to_string())?;
    let hash = digital(&mut zip)?;
    let json = serde_json::to_string(&serde_json::json!({ "versao": 1, "hash": hash, "dados": p.dados })).map_err(|e| e.to_string())?;
    let mut saida = zip::ZipWriter::new(Cursor::new(Vec::new()));
    let opc = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    for i in 0..zip.len() {
        let arq = zip.by_index_raw(i).map_err(|e| e.to_string())?;
        if arq.name() == "[Content_Types].xml" {
            drop(arq);
            let mut tipos = String::new();
            zip.by_index(i).map_err(|e| e.to_string())?.read_to_string(&mut tipos).map_err(|e| e.to_string())?;
            if !tipos.contains("Extension=\"json\"") {
                tipos = tipos.replacen("<Default ", "<Default Extension=\"json\" ContentType=\"application/json\"/><Default ", 1);
            }
            saida.start_file("[Content_Types].xml", opc).map_err(|e| e.to_string())?;
            saida.write_all(tipos.as_bytes()).map_err(|e| e.to_string())?;
        } else {
            saida.raw_copy_file(arq).map_err(|e| e.to_string())?;
        }
    }
    saida.start_file(PARTE, opc).map_err(|e| e.to_string())?;
    saida.write_all(json.as_bytes()).map_err(|e| e.to_string())?;
    Ok(saida.finish().map_err(|e| e.to_string())?.into_inner())
}

/// Resultado de abrir: os dados, se veio a cópia exata, e o que ficou de fora.
pub struct Aberto {
    pub dados: Dados,
    pub fiel: bool,
    pub avisos: Vec<String>,
}

fn hex_de_argb(argb: &str) -> Option<String> {
    let a = argb.trim();
    (a.len() == 8).then(|| format!("#{}", &a[2..]).to_lowercase()).or_else(|| (a.len() == 6).then(|| format!("#{a}").to_lowercase()))
}

fn estilo_de_umya(s: &umya_spreadsheet::Style) -> Estilo {
    let mut e = Estilo::default();
    if let Some(f) = s.get_font() {
        e.negrito = *f.get_bold();
        e.italico = *f.get_italic();
        e.sublinhado = !matches!(f.get_underline(), "" | "none");
        e.cor = hex_de_argb(f.get_color().get_argb()).filter(|c| c != "#000000");
    }
    if let Some(p) = s.get_fill().and_then(|f| f.get_pattern_fill()) {
        e.fundo = p.get_foreground_color().and_then(|c| hex_de_argb(c.get_argb())).filter(|c| c != "#ffffff");
    }
    if let Some(al) = s.get_alignment() {
        use umya_spreadsheet::HorizontalAlignmentValues as H;
        e.alinhar = match al.get_horizontal() {
            H::Left => Some("esquerda".into()),
            H::Center | H::CenterContinuous => Some("centro".into()),
            H::Right => Some("direita".into()),
            _ => None,
        };
        e.quebrar = *al.get_wrap_text();
    }
    if let Some(b) = s.get_borders() {
        e.borda = !matches!(b.get_left().get_border_style(), "" | "none");
    }
    if let Some(nf) = s.get_number_format() {
        let code = nf.get_format_code();
        let lower = code.to_lowercase();
        let casas = code.split_once('.').map(|(_, d)| d.chars().take_while(|c| *c == '0').count() as u8);
        e.formato = if code.contains("R$") || code.contains('$') || code.contains('€') {
            Formato::Moeda
        } else if code.contains('%') {
            Formato::Porcentagem
        } else if (lower.contains('d') && lower.contains('m')) || lower.contains("yy") {
            Formato::Data
        } else if code == "@" {
            Formato::Texto
        } else if code.contains("#,##0") || code.contains("0.0") {
            Formato::Numero
        } else {
            Formato::Geral
        };
        if matches!(e.formato, Formato::Numero | Formato::Moeda | Formato::Porcentagem) {
            e.casas = Some(casas.unwrap_or(0));
            if e.formato != Formato::Porcentagem && e.casas == Some(2) {
                e.casas = None;
            }
        }
    }
    e
}

pub fn de_xlsx(bytes: &[u8]) -> Result<Aberto, String> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| "esse arquivo não é uma planilha .xlsx".to_string())?;
    let parte: Option<String> = match zip.by_name(PARTE) {
        Ok(mut f) => {
            let mut s = String::new();
            let _ = f.read_to_string(&mut s);
            Some(s)
        }
        Err(_) => None,
    };
    if let Some(s) = parte {
        if let Ok(j) = serde_json::from_str::<serde_json::Value>(&s) {
            if j["hash"].as_str() == Some(digital(&mut zip)?.as_str()) {
                if let Ok(dados) = serde_json::from_value::<Dados>(j["dados"].clone()) {
                    return Ok(Aberto { dados, fiel: true, avisos: vec![] });
                }
            }
        }
    }
    let livro = umya_spreadsheet::reader::xlsx::read_reader(Cursor::new(bytes), true).map_err(|e| format!("não consegui ler a planilha: {e}"))?;
    let mut estilos: Vec<Estilo> = vec![Estilo::default()];
    let mut ids: HashMap<Estilo, u32> = HashMap::from([(Estilo::default(), 0)]);
    let mut abas = vec![];
    let mut avisos = vec![];
    for ws in livro.get_sheet_collection() {
        let mut aba = Aba::nova(ws.get_name());
        for cel in ws.get_cell_collection() {
            let co = cel.get_coordinate();
            let (l, c) = (co.get_row_num().saturating_sub(1), co.get_col_num().saturating_sub(1));
            if l >= MAX_LINHAS || c >= MAX_COLUNAS {
                continue;
            }
            let est = estilo_de_umya(cel.get_style());
            let id = *ids.entry(est.clone()).or_insert_with(|| {
                estilos.push(est);
                (estilos.len() - 1) as u32
            });
            let entrada = if cel.is_formula() {
                Some(Entrada::Formula(cel.get_formula().trim_start_matches('=').to_string()))
            } else {
                match cel.get_data_type() {
                    "n" => cel.get_value_number().map(Entrada::Num),
                    "b" => Some(Entrada::Bool(matches!(cel.get_value().as_ref(), "1" | "TRUE" | "true"))),
                    _ => {
                        let v = cel.get_value().to_string();
                        (!v.is_empty()).then_some(Entrada::Texto(v))
                    }
                }
            };
            match entrada {
                Some(e) => { aba.celulas.insert((l, c), Celula { entrada: e, estilo: id }); }
                None if id != 0 => { aba.celulas.insert((l, c), Celula { entrada: Entrada::Texto(String::new()), estilo: id }); }
                None => {}
            }
        }
        for col in ws.get_column_dimensions() {
            let c = col.get_col_num().saturating_sub(1);
            let w = *col.get_width();
            if w > 0.0 && c < MAX_COLUNAS {
                aba.larguras.insert(c, (w * 7.0 + 5.0).round());
            }
        }
        for row in ws.get_row_dimensions() {
            let l = row.get_row_num().saturating_sub(1);
            let h = *row.get_height();
            if *row.get_custom_height() && h > 0.0 && l < MAX_LINHAS {
                aba.alturas.insert(l, (h * 4.0 / 3.0).round());
            }
        }
        for m in ws.get_merge_cells() {
            let r = m.get_range();
            let mut pontas = r.split(":").filter_map(|x| super::endereco::ler(x.trim()));
            if let (Some((l1, c1, ..)), Some((l2, c2, ..))) = (pontas.next(), pontas.next()) {
                if l2 < MAX_LINHAS && c2 < MAX_COLUNAS { aba.mescladas.push((l1.min(l2), c1.min(c2), l1.max(l2), c1.max(c2))); }
            }
        }
        abas.push(aba);
    }
    avisos.push("gráficos, filtros e macros de outros programas não entram".into());
    Ok(Aberto { dados: Dados { abas, estilos, proximo_grafico: 1 }, fiel: false, avisos })
}

// ---------- .csv ----------

fn separar(linha: &str, sep: char) -> Vec<String> {
    let mut campos = vec![];
    let mut atual = String::new();
    let mut aspas = false;
    let mut it = linha.chars().peekable();
    while let Some(ch) = it.next() {
        match (ch, aspas) {
            ('"', true) if it.peek() == Some(&'"') => { atual.push('"'); it.next(); }
            ('"', _) => aspas = !aspas,
            (c, false) if c == sep => campos.push(std::mem::take(&mut atual)),
            (c, _) => atual.push(c),
        }
    }
    campos.push(atual);
    campos
}

/// Linhas do CSV respeitando quebras dentro de aspas.
fn registros(texto: &str) -> Vec<String> {
    let mut v = vec![];
    let mut atual = String::new();
    let mut aspas = false;
    for ch in texto.chars() {
        match ch {
            '"' => { aspas = !aspas; atual.push(ch); }
            '\n' if !aspas => v.push(std::mem::take(&mut atual).trim_end_matches('\r').to_string()),
            c => atual.push(c),
        }
    }
    if !atual.is_empty() {
        v.push(atual.trim_end_matches('\r').to_string());
    }
    v
}

pub fn de_csv(texto: &str) -> Dados {
    let texto = texto.trim_start_matches('\u{feff}');
    let regs = registros(texto);
    let amostra = regs.iter().take(20).cloned().collect::<Vec<_>>().join("\n");
    let sep = [';', '\t', ','].into_iter().max_by_key(|s| (amostra.matches(*s).count(), *s == ';')).unwrap_or(';');
    let mut p = Pasta::nova();
    for (l, r) in regs.iter().enumerate().take(MAX_LINHAS as usize) {
        for (c, v) in separar(r, sep).into_iter().enumerate().take(MAX_COLUNAS as usize) {
            let v = v.trim();
            if v.is_empty() {
                continue;
            }
            // com vírgula como separador, os números costumam vir com ponto decimal
            let en = sep == ',' && v.chars().all(|ch| ch.is_ascii_digit() || ch == '.' || ch == '-') && v.matches('.').count() <= 1;
            let (entrada, formato) = if en {
                (v.parse::<f64>().ok().map(Entrada::Num).or(Some(Entrada::Texto(v.into()))), None)
            } else if v.starts_with('=') {
                (Some(Entrada::Texto(v.into())), None)
            } else {
                interpretar(v).unwrap_or((Some(Entrada::Texto(v.into())), None))
            };
            if let Some(e) = entrada {
                let estilo = formato.map(|f| p.id_estilo(Estilo { formato: f, ..Default::default() })).unwrap_or(0);
                p.dados.abas[0].celulas.insert((l as u32, c as u32), Celula { entrada: e, estilo });
            }
        }
    }
    p.dados
}

/// A aba em CSV brasileiro: `;`, vírgula decimal, UTF-8 com BOM, valores como aparecem na tela.
pub fn para_csv(p: &Pasta, a: usize) -> String {
    let Some(aba) = p.dados.abas.get(a) else { return String::new() };
    let (ul, uc) = aba.extensao();
    let mut s = String::from("\u{feff}");
    for l in 0..ul {
        let linha: Vec<String> = (0..uc)
            .map(|c| {
                let t = aba.celulas.get(&(l, c)).map(|cel| mostrar(&p.valor(a, l, c), p.estilo(cel.estilo))).unwrap_or_default();
                if t.contains([';', '"', '\n', '\r']) { format!("\"{}\"", t.replace('"', "\"\"")) } else { t }
            })
            .collect();
        s.push_str(&linha.join(";"));
        s.push_str("\r\n");
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::calc::endereco;

    fn com(entradas: &[(&str, &str)]) -> Pasta {
        let mut p = Pasta::nova();
        for (end, t) in entradas {
            let (l, c, ..) = endereco::ler(end).unwrap();
            p.definir(0, l, c, t).unwrap();
        }
        p
    }

    #[test]
    fn xlsx_salvo_reabre_igual_e_tem_grafico_de_verdade() {
        let mut p = com(&[("A1", "Mês"), ("B1", "Vendas"), ("A2", "Jan"), ("B2", "R$ 10"), ("A3", "Fev"), ("B3", "15,5"), ("B4", "=SOMA(B2:B3)")]);
        p.formatar(0, (0, 0, 0, 1), &Mudanca { negrito: Some(true), fundo: Some(Some("#ffee00".into())), ..Default::default() }).unwrap();
        p.largura(0, 0, 160.0).unwrap();
        p.criar_grafico(0, "A1:B3", "colunas", 300.0, 40.0).unwrap();
        let bytes = para_xlsx(&p).unwrap();
        let mut zip = zip::ZipArchive::new(Cursor::new(bytes.as_slice())).unwrap();
        assert!(zip.by_name(PARTE).is_ok());
        assert!(zip.file_names().any(|n| n.starts_with("xl/charts/chart")), "gráfico de verdade no .xlsx");
        let mut f = String::new();
        zip.by_name("xl/worksheets/sheet1.xml").unwrap().read_to_string(&mut f).unwrap();
        assert!(f.contains("<f>SUM(B2:B3)</f>") && f.contains("<v>25.5</v>"), "{f}");
        let ab = de_xlsx(&bytes).unwrap();
        assert!(ab.fiel);
        assert_eq!(ab.dados, p.dados);
    }

    #[test]
    fn xlsx_de_outro_programa_entra_com_estilo_formula_e_largura() {
        let mut wb = Workbook::new();
        let ws = wb.add_worksheet();
        ws.set_name("Vendas").unwrap();
        let negrito = Format::new().set_bold().set_font_color(Color::RGB(0xC00000));
        let moeda = Format::new().set_num_format("\"R$\" #,##0.00");
        ws.write_string_with_format(0, 0, "Total", &negrito).unwrap();
        ws.write_number_with_format(1, 0, 1234.5, &moeda).unwrap();
        ws.write_number(2, 0, 10.0).unwrap();
        ws.write_formula(3, 0, "=SUM(A2:A3)").unwrap();
        ws.set_column_width_pixels(0, 150).unwrap();
        let bytes = wb.save_to_buffer().unwrap();
        let ab = de_xlsx(&bytes).unwrap();
        assert!(!ab.fiel);
        let p = Pasta::de_dados(ab.dados);
        assert_eq!(p.dados.abas[0].nome, "Vendas");
        let total = &p.dados.abas[0].celulas[&(0, 0)];
        assert!(p.estilo(total.estilo).negrito);
        assert_eq!(p.estilo(total.estilo).cor.as_deref(), Some("#c00000"));
        assert_eq!(mostrar(&p.valor(0, 1, 0), p.estilo(p.dados.abas[0].celulas[&(1, 0)].estilo)), "R$ 1.234,50");
        assert_eq!(p.conteudo(0, 3, 0), "=SOMA(A2:A3)");
        assert_eq!(mostrar(&p.valor(0, 3, 0), &Estilo::default()), "1244,5");
        assert!((p.dados.abas[0].larguras[&0] - 150.0).abs() < 12.0);
    }

    #[test]
    fn xlsx_mexido_fora_nao_usa_a_copia() {
        let p = com(&[("A1", "1")]);
        let bytes = para_xlsx(&p).unwrap();
        // troca o valor dentro da folha, como se outro programa tivesse editado
        let mut zip = zip::ZipArchive::new(Cursor::new(bytes.as_slice())).unwrap();
        let mut saida = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for i in 0..zip.len() {
            let mut f = zip.by_index(i).unwrap();
            let nome = f.name().to_string();
            let mut b = vec![];
            f.read_to_end(&mut b).unwrap();
            if nome == "xl/worksheets/sheet1.xml" {
                b = String::from_utf8(b).unwrap().replace("<v>1</v>", "<v>7</v>").into_bytes();
            }
            saida.start_file(nome, zip::write::SimpleFileOptions::default()).unwrap();
            saida.write_all(&b).unwrap();
        }
        let mexido = saida.finish().unwrap().into_inner();
        let ab = de_xlsx(&mexido).unwrap();
        assert!(!ab.fiel);
        assert_eq!(ab.dados.abas[0].celulas[&(0, 0)].entrada, Entrada::Num(7.0));
    }

    #[test]
    fn csv_brasileiro_e_americano() {
        let d = de_csv("\u{feff}Nome;Valor;Quando\r\n\"Silva; Ana\";1.234,50;25/12/2026\r\nBia;10%;\r\n");
        let p = Pasta::de_dados(d);
        assert_eq!(p.valor(0, 1, 0), Valor::Texto("Silva; Ana".into()));
        assert_eq!(p.valor(0, 1, 1), Valor::Num(1234.5));
        assert_eq!(mostrar(&p.valor(0, 1, 2), p.estilo(p.dados.abas[0].celulas[&(1, 2)].estilo)), "25/12/2026");
        assert_eq!(p.valor(0, 2, 1), Valor::Num(0.1));
        let en = Pasta::de_dados(de_csv("a,b\n1.5,2\n"));
        assert_eq!(en.valor(0, 1, 0), Valor::Num(1.5));
        let csv = para_csv(&p, 0);
        assert!(csv.starts_with('\u{feff}'));
        assert!(csv.contains("\"Silva; Ana\";1234,5;25/12/2026"), "{csv}");
    }
}