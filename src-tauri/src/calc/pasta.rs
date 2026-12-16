//! Pasta de trabalho: abas, células, estilos, cálculo, edição, desfazer e gráficos.
use super::endereco::{self, MAX_COLUNAS, MAX_LINHAS};
use super::formula::{self, Alvo, Eixo, Erro, Expr, Lingua, Op};
use super::funcoes::{self, chamar, comparar, data_para_serie, geral, ler_numero, serie_para_data, Arg, Valor};
use chrono::{Datelike, Local, NaiveDate, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};

pub const LARGURA_PADRAO: f64 = 100.0;
pub const ALTURA_LINHA: f64 = 24.0;
const MAX_DESFAZER: usize = 100;

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq, Hash, Default)]
#[serde(rename_all = "lowercase")]
pub enum Formato {
    #[default]
    Geral,
    Numero,
    Moeda,
    Porcentagem,
    Data,
    Texto,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Eq, Hash, Default)]
pub struct Estilo {
    #[serde(default)]
    pub negrito: bool,
    #[serde(default)]
    pub italico: bool,
    #[serde(default)]
    pub sublinhado: bool,
    #[serde(default)]
    pub cor: Option<String>,
    #[serde(default)]
    pub fundo: Option<String>,
    /// "esquerda", "centro", "direita"
    #[serde(default)]
    pub alinhar: Option<String>,
    #[serde(default)]
    pub quebrar: bool,
    #[serde(default)]
    pub borda: bool,
    #[serde(default)]
    pub formato: Formato,
    #[serde(default)]
    pub casas: Option<u8>,
}

/// Mudança de estilo pedida pela tela (só o que veio é trocado).
#[derive(Deserialize, Clone, Debug, Default)]
pub struct Mudanca {
    pub negrito: Option<bool>,
    pub italico: Option<bool>,
    pub sublinhado: Option<bool>,
    pub cor: Option<Option<String>>,
    pub fundo: Option<Option<String>>,
    pub alinhar: Option<Option<String>>,
    pub quebrar: Option<bool>,
    pub borda: Option<bool>,
    pub formato: Option<Formato>,
    pub casas: Option<Option<u8>>,
    /// +1 ou -1 casa decimal
    pub mais_casas: Option<i8>,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(tag = "t", content = "v")]
pub enum Entrada {
    Num(f64),
    Texto(String),
    Bool(bool),
    /// Fórmula no padrão do .xlsx, sem "=".
    Formula(String),
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Celula {
    pub entrada: Entrada,
    #[serde(default)]
    pub estilo: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Grafico {
    pub id: u32,
    /// "colunas", "barras", "linhas", "pizza"
    pub tipo: String,
    pub titulo: String,
    /// Intervalo dos dados, ex.: A1:C10 (na própria aba).
    pub intervalo: String,
    pub x: f64,
    pub y: f64,
    pub largura: f64,
    pub altura: f64,
}

mod mapa_celulas {
    use super::Celula;
    use serde::{Deserialize, Deserializer, Serialize, Serializer};
    use std::collections::BTreeMap;
    pub fn serialize<S: Serializer>(m: &BTreeMap<(u32, u32), Celula>, s: S) -> Result<S::Ok, S::Error> {
        m.iter().map(|((l, c), v)| (*l, *c, v)).collect::<Vec<_>>().serialize(s)
    }
    pub fn deserialize<'de, D: Deserializer<'de>>(d: D) -> Result<BTreeMap<(u32, u32), Celula>, D::Error> {
        Ok(Vec::<(u32, u32, Celula)>::deserialize(d)?.into_iter().map(|(l, c, v)| ((l, c), v)).collect())
    }
}

/// Formatação condicional: pinta as células da área que cumprem a regra.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Regra {
    pub area: (u32, u32, u32, u32),
    /// "maior", "menor", "entre", "igual", "contem" ou "duplicado"
    pub tipo: String,
    #[serde(default)]
    pub a: String,
    #[serde(default)]
    pub b: String,
    #[serde(default)]
    pub fundo: Option<String>,
    #[serde(default)]
    pub cor: Option<String>,
}

fn numero_de(s: &str) -> Option<f64> {
    let s = s.trim();
    if s.contains(',') { s.replace('.', "").replace(',', ".").parse().ok() } else { s.parse().ok() }
}

impl Regra {
    fn vale(&self, v: &Valor, texto: &str, repetidos: Option<&HashMap<String, usize>>) -> bool {
        let n = if let Valor::Num(n) = v { Some(*n) } else { None };
        match self.tipo.as_str() {
            "maior" => matches!((n, numero_de(&self.a)), (Some(x), Some(a)) if x > a),
            "menor" => matches!((n, numero_de(&self.a)), (Some(x), Some(a)) if x < a),
            "entre" => match (n, numero_de(&self.a), numero_de(&self.b)) {
                (Some(x), Some(a), Some(b)) => x >= a.min(b) && x <= a.max(b),
                _ => false,
            },
            "igual" => match (n, numero_de(&self.a)) {
                (Some(x), Some(a)) => x == a,
                _ => !texto.is_empty() && texto.to_lowercase() == self.a.trim().to_lowercase(),
            },
            "contem" => !self.a.is_empty() && texto.to_lowercase().contains(&self.a.to_lowercase()),
            "duplicado" => !texto.is_empty() && repetidos.and_then(|m| m.get(&texto.to_lowercase())).is_some_and(|q| *q > 1),
            _ => false,
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Aba {
    pub nome: String,
    #[serde(with = "mapa_celulas")]
    pub celulas: BTreeMap<(u32, u32), Celula>,
    #[serde(default)]
    pub larguras: BTreeMap<u32, f64>,
    #[serde(default)]
    pub graficos: Vec<Grafico>,
    #[serde(default)]
    pub regras: Vec<Regra>,
    /// Linhas e colunas congeladas (0 = nenhuma).
    #[serde(default)]
    pub congelar: (u32, u32),
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub filtro: Option<Filtro>,
    /// Alturas de linha diferentes da padrão (px).
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub alturas: BTreeMap<u32, f64>,
    /// Blocos de células mescladas (o conteúdo fica na primeira).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub mescladas: Vec<(u32, u32, u32, u32)>,
}

/// Filtro sobre um bloco: a primeira linha é o cabeçalho; cada coluna filtrada guarda os textos que continuam à vista.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Filtro {
    pub area: (u32, u32, u32, u32),
    #[serde(default)]
    pub colunas: BTreeMap<u32, Vec<String>>,
}

impl Aba {
    pub fn nova(nome: &str) -> Aba {
        Aba { nome: nome.into(), celulas: BTreeMap::new(), larguras: BTreeMap::new(), graficos: vec![], regras: vec![], congelar: (0, 0), filtro: None, alturas: BTreeMap::new(), mescladas: vec![] }
    }
    /// Última linha e coluna com algo (para colunas inteiras e para o tamanho da grade).
    pub fn extensao(&self) -> (u32, u32) {
        self.celulas.keys().fold((0, 0), |(l, c), (a, b)| (l.max(*a + 1), c.max(*b + 1)))
    }
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Dados {
    pub abas: Vec<Aba>,
    pub estilos: Vec<Estilo>,
    #[serde(default)]
    pub proximo_grafico: u32,
}

/// A pasta aberta: os dados, os valores calculados e o histórico de desfazer.
#[derive(Clone, Debug)]
pub struct Pasta {
    pub dados: Dados,
    pub valores: HashMap<(usize, u32, u32), Valor>,
    passado: Vec<Dados>,
    futuro: Vec<Dados>,
    copiado: Option<Copia>,
}

#[derive(Clone, Debug)]
struct Copia {
    tsv: String,
    l: u32,
    c: u32,
    celulas: Vec<(u32, u32, Celula)>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Visivel {
    pub l: u32,
    pub c: u32,
    pub texto: String,
    pub estilo: u32,
    /// "num" (alinha à direita), "erro", "bool" ou "texto"
    pub tipo: &'static str,
    /// Cores da formatação condicional, por cima do estilo.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fundo: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cor: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct Janela {
    pub celulas: Vec<Visivel>,
    pub larguras: Vec<(u32, f64)>,
    pub linhas: u32,
    pub colunas: u32,
    pub congelar: (u32, u32),
    pub filtro: Option<Filtro>,
    /// Linhas escondidas pelo filtro, em ordem.
    pub ocultas: Vec<u32>,
    pub alturas: Vec<(u32, f64)>,
    pub mescladas: Vec<(u32, u32, u32, u32)>,
}

// ---------- números na tela ----------

/// Número com `casas` decimais e, se pedido, ponto de milhar (formato brasileiro).
pub fn formatar_numero(n: f64, casas: usize, milhar: bool) -> String {
    // arredonda o meio para cima, como o Excel (o format! do Rust arredonda para o par)
    let f = 10f64.powi(casas as i32);
    let s = format!("{:.*}", casas, (n.abs() * f + 1e-7).round() / f);
    let (int, dec) = s.split_once('.').unwrap_or((&s, ""));
    let int = if milhar {
        let b = int.as_bytes();
        let mut o = String::new();
        for (i, ch) in b.iter().enumerate() {
            if i > 0 && (b.len() - i) % 3 == 0 {
                o.push('.');
            }
            o.push(*ch as char);
        }
        o
    } else {
        int.to_string()
    };
    let neg = n < 0.0 && s.chars().any(|c| c.is_ascii_digit() && c != '0');
    format!("{}{}{}", if neg { "-" } else { "" }, int, if dec.is_empty() { String::new() } else { format!(",{dec}") })
}

pub fn mostrar(v: &Valor, e: &Estilo) -> String {
    match v {
        Valor::Vazio => String::new(),
        Valor::Texto(s) => s.clone(),
        Valor::Bool(b) => if *b { "VERDADEIRO" } else { "FALSO" }.into(),
        Valor::Erro(er) => er.pt().into(),
        Valor::Num(n) => match e.formato {
            Formato::Geral | Formato::Texto => match e.casas {
                Some(c) => formatar_numero(*n, c as usize, false),
                None => geral(*n),
            },
            Formato::Numero => formatar_numero(*n, e.casas.unwrap_or(2) as usize, true),
            Formato::Moeda => {
                let s = formatar_numero(n.abs(), e.casas.unwrap_or(2) as usize, true);
                if *n < 0.0 { format!("-R$ {s}") } else { format!("R$ {s}") }
            }
            Formato::Porcentagem => format!("{}%", formatar_numero(n * 100.0, e.casas.unwrap_or(0) as usize, true)),
            Formato::Data => serie_para_data(*n).map(|d| format!("{:02}/{:02}/{}", d.day(), d.month(), d.year())).unwrap_or_else(|| "#####".into()),
        },
    }
}

/// O que a pessoa digitou: entrada guardada e o formato que combina com ela.
pub fn interpretar(texto: &str) -> Result<(Option<Entrada>, Option<Formato>), String> {
    let t = texto.trim();
    if t.is_empty() {
        return Ok((None, None));
    }
    if let Some(f) = texto.strip_prefix('=') {
        return formula::para_xlsx(f).map(|x| (Some(Entrada::Formula(x)), None)).map_err(|e| format!("Fórmula com erro: {e}."));
    }
    if let Some(s) = texto.strip_prefix('\'') {
        return Ok((Some(Entrada::Texto(s.into())), None));
    }
    match t.to_uppercase().as_str() {
        "VERDADEIRO" | "TRUE" => return Ok((Some(Entrada::Bool(true)), None)),
        "FALSO" | "FALSE" => return Ok((Some(Entrada::Bool(false)), None)),
        _ => {}
    }
    let neg = t.starts_with('-');
    if let Some(m) = t.trim_start_matches('-').strip_prefix("R$") {
        if let Some(n) = ler_numero(m) {
            return Ok((Some(Entrada::Num(if neg { -n } else { n })), Some(Formato::Moeda)));
        }
    }
    if t.ends_with('%') {
        if let Some(n) = ler_numero(t) {
            return Ok((Some(Entrada::Num(n)), Some(Formato::Porcentagem)));
        }
    }
    let partes: Vec<&str> = t.split('/').collect();
    if (2..=3).contains(&partes.len()) && partes.iter().all(|p| !p.is_empty() && p.len() <= 4 && p.chars().all(|c| c.is_ascii_digit())) {
        let d: u32 = partes[0].parse().unwrap_or(0);
        let m: u32 = partes[1].parse().unwrap_or(0);
        let a: i32 = match partes.get(2) {
            Some(x) if x.len() <= 2 => 2000 + x.parse::<i32>().unwrap_or(0),
            Some(x) => x.parse().unwrap_or(0),
            None => Local::now().year(),
        };
        if let Some(data) = NaiveDate::from_ymd_opt(a, m, d) {
            return Ok((Some(Entrada::Num(data_para_serie(data))), Some(Formato::Data)));
        }
    }
    if !t.chars().any(|c| c.is_alphabetic() && c != 'e' && c != 'E') {
        if let Some(n) = ler_numero(t) {
            return Ok((Some(Entrada::Num(n)), None));
        }
    }
    Ok((Some(Entrada::Texto(texto.to_string())), None))
}

// ---------- cálculo ----------

struct Calculo<'a> {
    dados: &'a Dados,
    feitos: HashMap<(usize, u32, u32), Valor>,
    andando: HashSet<(usize, u32, u32)>,
    hoje: f64,
    agora: f64,
}

trait Simples {
    fn valor_simples(&self) -> Valor;
}
impl Simples for Arg {
    fn valor_simples(&self) -> Valor {
        match self {
            Arg::V(x) => x.clone(),
            Arg::M(m) => match (m.len(), m.first().map(|l| l.len())) {
                (1, Some(1)) => m[0][0].clone(),
                (0, _) => Valor::Vazio,
                _ => Valor::Erro(Erro::Valor),
            },
        }
    }
}

impl<'a> Calculo<'a> {
    fn aba_de(&self, atual: usize, r: &formula::Ref) -> Option<usize> {
        match &r.aba {
            None => Some(atual),
            Some(n) => self.dados.abas.iter().position(|a| a.nome.eq_ignore_ascii_case(n)),
        }
    }

    fn celula(&mut self, a: usize, l: u32, c: u32) -> Valor {
        let chave = (a, l, c);
        if let Some(v) = self.feitos.get(&chave) {
            return v.clone();
        }
        let Some(cel) = self.dados.abas[a].celulas.get(&(l, c)) else { return Valor::Vazio };
        let v = match &cel.entrada {
            Entrada::Num(n) => Valor::Num(*n),
            Entrada::Texto(s) if s.is_empty() => Valor::Vazio,
            Entrada::Texto(s) => Valor::Texto(s.clone()),
            Entrada::Bool(b) => Valor::Bool(*b),
            Entrada::Formula(f) => {
                if !self.andando.insert(chave) {
                    return Valor::Erro(Erro::Circ);
                }
                let v = match formula::ler(f, Lingua::Xlsx) {
                    Ok(e) => self.avaliar(&e, a).valor_simples(),
                    Err(_) => Valor::Erro(Erro::Nome),
                };
                self.andando.remove(&chave);
                v
            }
        };
        self.feitos.insert(chave, v.clone());
        v
    }

    fn bloco(&mut self, a: usize, r: &formula::Ref) -> Arg {
        let (l1, c1, l2, c2) = r.retangulo();
        let (ul, uc) = self.dados.abas[a].extensao();
        let inteira = matches!(r.alvo, Alvo::Colunas(..) | Alvo::Linhas(..));
        if inteira && (ul == 0 || uc == 0) {
            return Arg::M(vec![]);
        }
        let (l2, c2) = if inteira { (l2.min(ul.saturating_sub(1)).max(l1), c2.min(uc.saturating_sub(1)).max(c1)) } else { (l2, c2) };
        Arg::M((l1..=l2).map(|l| (c1..=c2).map(|c| self.celula(a, l, c)).collect()).collect())
    }

    fn avaliar(&mut self, e: &Expr, aba: usize) -> Arg {
        let v = Arg::V;
        match e {
            Expr::Num(n) => v(Valor::Num(*n)),
            Expr::Texto(s) => v(Valor::Texto(s.clone())),
            Expr::Bool(b) => v(Valor::Bool(*b)),
            Expr::Erro(er) => v(Valor::Erro(*er)),
            Expr::Ref(r) => {
                let Some(a) = self.aba_de(aba, r) else { return v(Valor::Erro(Erro::Ref)) };
                match &r.alvo {
                    Alvo::Celula(k) => v(self.celula(a, k.l, k.c)),
                    _ => self.bloco(a, r),
                }
            }
            Expr::Neg(x) => v(match self.avaliar(x, aba).valor_simples().num() {
                Ok(n) => Valor::Num(-n),
                Err(er) => Valor::Erro(er),
            }),
            Expr::Pct(x) => v(match self.avaliar(x, aba).valor_simples().num() {
                Ok(n) => Valor::Num(n / 100.0),
                Err(er) => Valor::Erro(er),
            }),
            Expr::Bin(op, a, b) => {
                let x = self.avaliar(a, aba).valor_simples();
                let y = self.avaliar(b, aba).valor_simples();
                v(binario(*op, &x, &y))
            }
            Expr::Func(nome, args) => match nome.as_str() {
                "IF" => {
                    let cond = args.first().map(|a| self.avaliar(a, aba).valor_simples()).unwrap_or(Valor::Erro(Erro::Valor));
                    match cond.logico() {
                        Ok(true) => args.get(1).map(|a| self.avaliar(a, aba)).unwrap_or(v(Valor::Bool(true))),
                        Ok(false) => args.get(2).map(|a| self.avaliar(a, aba)).unwrap_or(v(Valor::Bool(false))),
                        Err(er) => v(Valor::Erro(er)),
                    }
                }
                "IFERROR" => {
                    let x = args.first().map(|a| self.avaliar(a, aba)).unwrap_or(v(Valor::Vazio));
                    if matches!(x.valor_simples(), Valor::Erro(_)) {
                        args.get(1).map(|a| self.avaliar(a, aba)).unwrap_or(v(Valor::Texto(String::new())))
                    } else {
                        x
                    }
                }
                _ => {
                    if !funcoes::conhecida(nome) {
                        return v(Valor::Erro(Erro::Nome));
                    }
                    let vals: Vec<Arg> = args.iter().map(|a| self.avaliar(a, aba)).collect();
                    let sorteio = (self.agora.fract() * 9301.0 + 49297.0) % 233280.0 / 233280.0;
                    v(chamar(nome, &vals, self.hoje, self.agora, sorteio))
                }
            },
        }
    }
}

fn binario(op: Op, x: &Valor, y: &Valor) -> Valor {
    if let Valor::Erro(e) = x {
        return Valor::Erro(*e);
    }
    if let Valor::Erro(e) = y {
        return Valor::Erro(*e);
    }
    let num = |f: fn(f64, f64) -> Valor| match (x.num(), y.num()) {
        (Ok(a), Ok(b)) => f(a, b),
        (Err(e), _) | (_, Err(e)) => Valor::Erro(e),
    };
    use std::cmp::Ordering::*;
    let ord = || comparar(x, y);
    match op {
        Op::Soma => num(|a, b| Valor::Num(a + b)),
        Op::Sub => num(|a, b| Valor::Num(a - b)),
        Op::Mul => num(|a, b| Valor::Num(a * b)),
        Op::Div => num(|a, b| if b == 0.0 { Valor::Erro(Erro::Div0) } else { Valor::Num(a / b) }),
        Op::Pot => num(|a, b| {
            let r = a.powf(b);
            if r.is_finite() { Valor::Num(r) } else { Valor::Erro(Erro::Num) }
        }),
        Op::Conc => match (x.texto(), y.texto()) {
            (Ok(a), Ok(b)) => Valor::Texto(a + b.as_str()),
            (Err(e), _) | (_, Err(e)) => Valor::Erro(e),
        },
        Op::Ig => Valor::Bool(ord() == Equal),
        Op::Dif => Valor::Bool(ord() != Equal),
        Op::Men => Valor::Bool(ord() == Less),
        Op::Mai => Valor::Bool(ord() == Greater),
        Op::MenIg => Valor::Bool(ord() != Greater),
        Op::MaiIg => Valor::Bool(ord() != Less),
    }
}

/// Intervalo "A1:C3" (ou "B2") em (l1, c1, l2, c2).
pub fn ler_intervalo(s: &str) -> Option<(u32, u32, u32, u32)> {
    let (a, b) = s.split_once(':').unwrap_or((s, s));
    let (l1, c1, ..) = endereco::ler(a.trim())?;
    let (l2, c2, ..) = endereco::ler(b.trim())?;
    Some((l1.min(l2), c1.min(c2), l1.max(l2), c1.max(c2)))
}
impl Pasta {
    pub fn nova() -> Pasta {
        Pasta::de_dados(Dados { abas: vec![Aba::nova("Planilha1")], estilos: vec![Estilo::default()], proximo_grafico: 1 })
    }

    pub fn de_dados(mut dados: Dados) -> Pasta {
        if dados.estilos.is_empty() {
            dados.estilos.push(Estilo::default());
        }
        if dados.abas.is_empty() {
            dados.abas.push(Aba::nova("Planilha1"));
        }
        let mut p = Pasta { dados, valores: HashMap::new(), passado: vec![], futuro: vec![], copiado: None };
        p.recalcular();
        p
    }

    pub fn recalcular(&mut self) {
        let agora = Local::now();
        let hoje = data_para_serie(agora.date_naive());
        let agora_s = hoje + (agora.num_seconds_from_midnight() as f64) / 86400.0;
        let mut calc = Calculo { dados: &self.dados, feitos: HashMap::new(), andando: HashSet::new(), hoje, agora: agora_s };
        let formulas: Vec<(usize, u32, u32)> = self
            .dados
            .abas
            .iter()
            .enumerate()
            .flat_map(|(a, aba)| aba.celulas.iter().filter(|(_, c)| matches!(c.entrada, Entrada::Formula(_))).map(move |((l, c), _)| (a, *l, *c)))
            .collect();
        for &(a, l, c) in &formulas {
            calc.celula(a, l, c);
        }
        let feitos = calc.feitos;
        self.valores = formulas.into_iter().filter_map(|k| feitos.get(&k).map(|v| (k, v.clone()))).collect();
    }

    pub fn valor(&self, a: usize, l: u32, c: u32) -> Valor {
        if let Some(v) = self.valores.get(&(a, l, c)) {
            return v.clone();
        }
        match self.dados.abas.get(a).and_then(|x| x.celulas.get(&(l, c))).map(|c| &c.entrada) {
            Some(Entrada::Num(n)) => Valor::Num(*n),
            Some(Entrada::Texto(s)) if !s.is_empty() => Valor::Texto(s.clone()),
            Some(Entrada::Bool(b)) => Valor::Bool(*b),
            _ => Valor::Vazio,
        }
    }

    pub fn estilo(&self, id: u32) -> &Estilo {
        self.dados.estilos.get(id as usize).unwrap_or(&self.dados.estilos[0])
    }

    pub fn id_estilo(&mut self, e: Estilo) -> u32 {
        if let Some(i) = self.dados.estilos.iter().position(|x| *x == e) {
            return i as u32;
        }
        self.dados.estilos.push(e);
        (self.dados.estilos.len() - 1) as u32
    }

    fn guardar(&mut self) {
        self.passado.push(self.dados.clone());
        if self.passado.len() > MAX_DESFAZER {
            self.passado.remove(0);
        }
        self.futuro.clear();
    }

    pub fn desfazer(&mut self) -> bool {
        let Some(d) = self.passado.pop() else { return false };
        self.futuro.push(std::mem::replace(&mut self.dados, d));
        self.recalcular();
        true
    }

    pub fn refazer(&mut self) -> bool {
        let Some(d) = self.futuro.pop() else { return false };
        self.passado.push(std::mem::replace(&mut self.dados, d));
        self.recalcular();
        true
    }

    fn aba(&self, a: usize) -> Result<&Aba, String> {
        self.dados.abas.get(a).ok_or_else(|| "essa aba não existe".into())
    }

    /// O que aparece na barra de fórmulas (fórmula em português).
    pub fn conteudo(&self, a: usize, l: u32, c: u32) -> String {
        match self.dados.abas.get(a).and_then(|x| x.celulas.get(&(l, c))) {
            None => String::new(),
            Some(cel) => match &cel.entrada {
                Entrada::Formula(f) => format!("={}", formula::para_pt(f)),
                Entrada::Texto(s) => {
                    let parece_outra_coisa = interpretar(s).ok().and_then(|x| x.0).is_some_and(|e| !matches!(e, Entrada::Texto(_)));
                    if parece_outra_coisa { format!("'{s}") } else { s.clone() }
                }
                Entrada::Bool(b) => if *b { "VERDADEIRO" } else { "FALSO" }.into(),
                Entrada::Num(n) => {
                    let e = self.estilo(cel.estilo);
                    match e.formato {
                        Formato::Data => mostrar(&Valor::Num(*n), e),
                        Formato::Porcentagem => format!("{}%", geral(n * 100.0)),
                        _ => geral(*n),
                    }
                }
            },
        }
    }

    /// A pessoa digitou numa célula.
    pub fn definir(&mut self, a: usize, l: u32, c: u32, texto: &str) -> Result<(), String> {
        self.aba(a)?;
        if l >= MAX_LINHAS || c >= MAX_COLUNAS {
            return Err("fora da planilha".into());
        }
        let (entrada, formato) = interpretar(texto)?;
        self.guardar();
        let atual = self.dados.abas[a].celulas.get(&(l, c)).map(|x| x.estilo).unwrap_or(0);
        match entrada {
            None if atual == 0 => {
                self.dados.abas[a].celulas.remove(&(l, c));
            }
            None => {
                self.dados.abas[a].celulas.insert((l, c), Celula { entrada: Entrada::Texto(String::new()), estilo: atual });
            }
            Some(e) => {
                let mut estilo = atual;
                if let Some(f) = formato {
                    let mut est = self.dados.estilos[atual as usize].clone();
                    if est.formato == Formato::Geral {
                        est.formato = f;
                        estilo = self.id_estilo(est);
                    }
                }
                self.dados.abas[a].celulas.insert((l, c), Celula { entrada: e, estilo });
            }
        }
        self.recalcular();
        Ok(())
    }

    fn chaves_em(&self, a: usize, (l1, c1, l2, c2): (u32, u32, u32, u32)) -> Vec<(u32, u32)> {
        self.dados.abas[a].celulas.range((l1, 0)..=(l2, u32::MAX)).filter(|((_, c), _)| *c >= c1 && *c <= c2).map(|(k, _)| *k).collect()
    }

    /// Apaga o conteúdo (mantém a formatação).
    pub fn limpar(&mut self, a: usize, area: (u32, u32, u32, u32)) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        for k in self.chaves_em(a, area) {
            let aba = &mut self.dados.abas[a];
            if aba.celulas[&k].estilo == 0 {
                aba.celulas.remove(&k);
            } else {
                aba.celulas.get_mut(&k).unwrap().entrada = Entrada::Texto(String::new());
            }
        }
        self.recalcular();
        Ok(())
    }

    pub fn formatar(&mut self, a: usize, (l1, c1, l2, c2): (u32, u32, u32, u32), m: &Mudanca) -> Result<(), String> {
        self.aba(a)?;
        if (l2 - l1 + 1) as u64 * (c2 - c1 + 1) as u64 > 2_000_000 {
            return Err("seleção grande demais para formatar".into());
        }
        self.guardar();
        let mut cache: HashMap<u32, u32> = HashMap::new();
        for l in l1..=l2 {
            for c in c1..=c2 {
                let atual = self.dados.abas[a].celulas.get(&(l, c)).map(|x| x.estilo).unwrap_or(0);
                let novo = match cache.get(&atual) {
                    Some(n) => *n,
                    None => {
                        let mut e = self.dados.estilos[atual as usize].clone();
                        if let Some(v) = m.negrito { e.negrito = v }
                        if let Some(v) = m.italico { e.italico = v }
                        if let Some(v) = m.sublinhado { e.sublinhado = v }
                        if let Some(v) = &m.cor { e.cor = v.clone() }
                        if let Some(v) = &m.fundo { e.fundo = v.clone() }
                        if let Some(v) = &m.alinhar { e.alinhar = v.clone() }
                        if let Some(v) = m.quebrar { e.quebrar = v }
                        if let Some(v) = m.borda { e.borda = v }
                        if let Some(v) = m.formato { e.formato = v }
                        if let Some(v) = m.casas { e.casas = v }
                        if let Some(d) = m.mais_casas {
                            let base = e.casas.unwrap_or(match e.formato { Formato::Numero | Formato::Moeda => 2, _ => 0 }) as i8;
                            e.casas = Some((base + d).clamp(0, 10) as u8);
                        }
                        let n = self.id_estilo(e);
                        cache.insert(atual, n);
                        n
                    }
                };
                let aba = &mut self.dados.abas[a];
                match aba.celulas.get_mut(&(l, c)) {
                    Some(cel) => cel.estilo = novo,
                    None if novo != 0 => {
                        aba.celulas.insert((l, c), Celula { entrada: Entrada::Texto(String::new()), estilo: novo });
                    }
                    None => {}
                }
            }
        }
        Ok(())
    }

    pub fn altura(&mut self, a: usize, l: u32, px: f64) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        let px = px.clamp(12.0, 600.0);
        if (px - ALTURA_LINHA).abs() < 0.5 { self.dados.abas[a].alturas.remove(&l); } else { self.dados.abas[a].alturas.insert(l, px); }
        Ok(())
    }

    /// Mescla o bloco (fica só o conteúdo da primeira célula) ou, se ele já toca blocos mesclados, desfaz esses blocos.
    /// Devolve se mesclou e se apagou conteúdo de outras células.
    pub fn mesclar(&mut self, a: usize, area: (u32, u32, u32, u32)) -> Result<(bool, bool), String> {
        self.aba(a)?;
        let (l1, c1, l2, c2) = area;
        let toca = |m: &(u32, u32, u32, u32)| m.0 <= l2 && m.2 >= l1 && m.1 <= c2 && m.3 >= c1;
        if self.dados.abas[a].mescladas.iter().any(toca) {
            self.guardar();
            self.dados.abas[a].mescladas.retain(|m| !toca(m));
            return Ok((false, false));
        }
        if l1 == l2 && c1 == c2 { return Err("Selecione mais de uma célula para mesclar.".into()) }
        self.guardar();
        let outras: Vec<(u32, u32)> = self.chaves_em(a, area).into_iter().filter(|&k| k != (l1, c1)).collect();
        let apagou = outras.iter().any(|k| self.dados.abas[a].celulas.get(k).is_some_and(|c| !matches!(&c.entrada, Entrada::Texto(t) if t.is_empty())));
        for k in outras { self.dados.abas[a].celulas.remove(&k); }
        self.dados.abas[a].mescladas.push(area);
        self.recalcular();
        Ok((true, apagou))
    }

    pub fn largura(&mut self, a: usize, c: u32, px: f64) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        self.dados.abas[a].larguras.insert(c, px.clamp(24.0, 1200.0));
        Ok(())
    }

    /// Valores na tela para a área visível.
    pub fn janela(&self, a: usize, area: (u32, u32, u32, u32)) -> Result<Janela, String> {
        let aba = self.aba(a)?;
        // valores repetidos de cada regra "duplicado" (contados na área inteira da regra)
        let repetidos: Vec<Option<HashMap<String, usize>>> = aba
            .regras
            .iter()
            .map(|r| {
                (r.tipo == "duplicado").then(|| {
                    let mut m = HashMap::new();
                    for (l, c) in self.chaves_em(a, r.area) {
                        let t = mostrar(&self.valor(a, l, c), self.estilo(aba.celulas[&(l, c)].estilo)).to_lowercase();
                        if !t.is_empty() {
                            *m.entry(t).or_insert(0) += 1;
                        }
                    }
                    m
                })
            })
            .collect();
        let celulas = self
            .chaves_em(a, area)
            .into_iter()
            .map(|(l, c)| {
                let cel = &aba.celulas[&(l, c)];
                let v = self.valor(a, l, c);
                let texto = mostrar(&v, self.estilo(cel.estilo));
                let regra = aba.regras.iter().enumerate().find(|(i, r)| {
                    let (l1, c1, l2, c2) = r.area;
                    l >= l1 && l <= l2 && c >= c1 && c <= c2 && r.vale(&v, &texto, repetidos[*i].as_ref())
                });
                Visivel {
                    l,
                    c,
                    fundo: regra.and_then(|(_, r)| r.fundo.clone()),
                    cor: regra.and_then(|(_, r)| r.cor.clone()),
                    texto,
                    estilo: cel.estilo,
                    tipo: match v {
                        Valor::Num(_) => "num",
                        Valor::Erro(_) => "erro",
                        Valor::Bool(_) => "bool",
                        _ => "texto",
                    },
                }
            })
            .collect();
        let (ul, uc) = aba.extensao();
        Ok(Janela { celulas, larguras: aba.larguras.iter().map(|(c, w)| (*c, *w)).collect(), linhas: ul, colunas: uc, congelar: aba.congelar, filtro: aba.filtro.clone(), ocultas: self.ocultas(a), alturas: aba.alturas.iter().map(|(l, h)| (*l, *h)).collect(), mescladas: aba.mescladas.clone() })
    }

    /// Bloco de dados em volta da célula (até achar linha e coluna vazias), como a seleção automática de toda planilha.
    pub fn regiao(&self, a: usize, l: u32, c: u32) -> Result<(u32, u32, u32, u32), String> {
        let aba = self.aba(a)?;
        let tem = |l: u32, c: u32| aba.celulas.get(&(l, c)).is_some_and(|x| !matches!(&x.entrada, Entrada::Texto(s) if s.is_empty()));
        let (mut l1, mut c1, mut l2, mut c2) = (l, c, l, c);
        loop {
            let mut mudou = false;
            if l1 > 0 && (c1..=c2).any(|c| tem(l1 - 1, c)) { l1 -= 1; mudou = true; }
            if l2 + 1 < MAX_LINHAS && (c1..=c2).any(|c| tem(l2 + 1, c)) { l2 += 1; mudou = true; }
            if c1 > 0 && (l1..=l2).any(|l| tem(l, c1 - 1)) { c1 -= 1; mudou = true; }
            if c2 + 1 < MAX_COLUNAS && (l1..=l2).any(|l| tem(l, c2 + 1)) { c2 += 1; mudou = true; }
            if !mudou { break; }
        }
        Ok((l1, c1, l2, c2))
    }

    /// Classifica as linhas da área pela coluna `col`. A primeira linha fica parada quando parece cabeçalho
    /// (só textos, e a linha de baixo tem número). Vazios vão sempre para o fim. Devolve se havia cabeçalho.
    pub fn classificar(&mut self, a: usize, (l1, c1, l2, c2): (u32, u32, u32, u32), col: u32, crescente: bool) -> Result<bool, String> {
        let aba = self.aba(a)?;
        let texto_em = |l: u32, c: u32| matches!(aba.celulas.get(&(l, c)).map(|x| &x.entrada), Some(Entrada::Texto(s)) if !s.is_empty());
        let cabecalho = l2 > l1
            && (c1..=c2).all(|c| texto_em(l1, c) || !aba.celulas.contains_key(&(l1, c)))
            && (c1..=c2).any(|c| texto_em(l1, c))
            && (c1..=c2).any(|c| aba.celulas.contains_key(&(l1 + 1, c)) && !texto_em(l1 + 1, c));
        let ini = if cabecalho { l1 + 1 } else { l1 };
        if ini >= l2 {
            return Ok(cabecalho);
        }
        let mut ordem: Vec<u32> = (ini..=l2).collect();
        let chave = |l: u32| self.valor(a, l, col);
        ordem.sort_by(|x, y| {
            let (vx, vy) = (chave(*x), chave(*y));
            let classe = |v: &Valor| match v { Valor::Num(_) => 0, Valor::Texto(_) => 1, Valor::Bool(_) => 2, Valor::Erro(_) => 3, Valor::Vazio => 4 };
            let (kx, ky) = (classe(&vx), classe(&vy));
            if kx == 4 || ky == 4 {
                return kx.cmp(&ky); // vazios no fim, nos dois sentidos
            }
            let o = match (&vx, &vy) {
                (Valor::Num(p), Valor::Num(q)) => p.partial_cmp(q).unwrap_or(std::cmp::Ordering::Equal),
                (Valor::Texto(p), Valor::Texto(q)) => p.to_lowercase().cmp(&q.to_lowercase()),
                (Valor::Bool(p), Valor::Bool(q)) => p.cmp(q),
                _ => kx.cmp(&ky),
            };
            if crescente { o } else { o.reverse() }
        });
        self.guardar();
        let antigas: Vec<((u32, u32), Celula)> = self.chaves_em(a, (ini, c1, l2, c2)).into_iter().map(|k| (k, self.dados.abas[a].celulas.remove(&k).unwrap())).collect();
        let por_pos: HashMap<(u32, u32), Celula> = antigas.into_iter().collect();
        for (i, origem) in ordem.iter().enumerate() {
            let destino = ini + i as u32;
            for c in c1..=c2 {
                let Some(cel) = por_pos.get(&(*origem, c)) else { continue };
                let entrada = match &cel.entrada {
                    Entrada::Formula(f) if destino != *origem => match formula::ler(f, Lingua::Xlsx) {
                        Ok(e) => Entrada::Formula(formula::escrever(&formula::deslocar(&e, destino as i64 - *origem as i64, 0), Lingua::Xlsx)),
                        Err(_) => cel.entrada.clone(),
                    },
                    outra => outra.clone(),
                };
                self.dados.abas[a].celulas.insert((destino, c), Celula { entrada, estilo: cel.estilo });
            }
        }
        self.recalcular();
        Ok(cabecalho)
    }

    pub fn definir_regras(&mut self, a: usize, regras: Vec<Regra>) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        self.dados.abas[a].regras = regras;
        Ok(())
    }

    /// Texto que a célula mostra ("" se vazia).
    pub fn texto_em(&self, a: usize, l: u32, c: u32) -> String {
        let Ok(aba) = self.aba(a) else { return String::new() };
        aba.celulas.get(&(l, c)).map(|cel| mostrar(&self.valor(a, l, c), self.estilo(cel.estilo))).unwrap_or_default()
    }

    /// Linhas que o filtro esconde.
    pub fn ocultas(&self, a: usize) -> Vec<u32> {
        let Some(f) = self.aba(a).ok().and_then(|x| x.filtro.as_ref()) else { return vec![] };
        if f.colunas.is_empty() { return vec![] }
        let conjuntos: Vec<(u32, std::collections::HashSet<String>)> = f.colunas.iter().map(|(c, v)| (*c, v.iter().map(|s| s.to_lowercase()).collect())).collect();
        (f.area.0 + 1..=f.area.2).filter(|&l| conjuntos.iter().any(|(c, ok)| !ok.contains(&self.texto_em(a, l, *c).to_lowercase()))).collect()
    }

    /// Liga o filtro num bloco (com cabeçalho) ou desliga (None).
    pub fn filtrar(&mut self, a: usize, area: Option<(u32, u32, u32, u32)>) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        self.dados.abas[a].filtro = area.map(|area| Filtro { area, colunas: BTreeMap::new() });
        Ok(())
    }

    /// Valores diferentes de uma coluna do filtro (sem o cabeçalho), em ordem; "" quer dizer vazias.
    pub fn valores_filtro(&self, a: usize, c: u32) -> Result<Vec<String>, String> {
        let f = self.aba(a)?.filtro.as_ref().ok_or("Sem filtro nesta aba.")?;
        let mut vistos: Vec<String> = vec![];
        let mut chaves = std::collections::HashSet::new();
        for l in f.area.0 + 1..=f.area.2 {
            let t = self.texto_em(a, l, c);
            if chaves.insert(t.to_lowercase()) { vistos.push(t); }
        }
        vistos.sort_by(|x, y| match (numero_de(x), numero_de(y)) {
            (Some(p), Some(q)) => p.partial_cmp(&q).unwrap_or(std::cmp::Ordering::Equal),
            _ => (x.is_empty(), x.to_lowercase()).cmp(&(y.is_empty(), y.to_lowercase())),
        });
        Ok(vistos)
    }

    /// Escolhe o que fica à vista numa coluna do filtro (None = tudo).
    pub fn filtrar_coluna(&mut self, a: usize, c: u32, valores: Option<Vec<String>>) -> Result<(), String> {
        let f = self.aba(a)?.filtro.as_ref().ok_or("Sem filtro nesta aba.")?;
        if c < f.area.1 || c > f.area.3 { return Err("Essa coluna está fora do filtro.".into()) }
        self.guardar();
        let f = self.dados.abas[a].filtro.as_mut().unwrap();
        match valores { Some(v) => { f.colunas.insert(c, v); } None => { f.colunas.remove(&c); } }
        Ok(())
    }

    pub fn congelar(&mut self, a: usize, linhas: u32, colunas: u32) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        self.dados.abas[a].congelar = (linhas.min(200), colunas.min(50));
        Ok(())
    }

    /// Copia o intervalo: guarda fórmulas e formatação e devolve o texto (TSV) para a área de transferência.
    pub fn copiar(&mut self, a: usize, (l1, c1, l2, c2): (u32, u32, u32, u32)) -> Result<String, String> {
        let aba = self.aba(a)?;
        let tsv = (l1..=l2)
            .map(|l| (c1..=c2).map(|c| aba.celulas.get(&(l, c)).map(|cel| mostrar(&self.valor(a, l, c), self.estilo(cel.estilo))).unwrap_or_default()).collect::<Vec<_>>().join("\t"))
            .collect::<Vec<_>>()
            .join("\n");
        let celulas = self.chaves_em(a, (l1, c1, l2, c2)).into_iter().map(|(l, c)| (l - l1, c - c1, aba.celulas[&(l, c)].clone())).collect();
        self.copiado = Some(Copia { tsv: tsv.clone(), l: l1, c: c1, celulas });
        Ok(tsv)
    }

    /// Cola em (l, c). Se o texto é o que foi copiado aqui, cola com fórmulas (ajustadas) e formatação;
    /// senão, cola como valores. `recortar`: apaga a origem (e não ajusta as fórmulas).
    pub fn colar(&mut self, a: usize, l: u32, c: u32, texto: &str, recortar: Option<(usize, (u32, u32, u32, u32))>) -> Result<(u32, u32), String> {
        self.aba(a)?;
        let normal = texto.replace("\r\n", "\n");
        let interno = self.copiado.clone().filter(|x| x.tsv == normal.trim_end_matches('\n'));
        self.guardar();
        if let (Some(_), Some((ra, area))) = (&interno, recortar) {
            if ra < self.dados.abas.len() {
                for k in self.chaves_em(ra, area) {
                    self.dados.abas[ra].celulas.remove(&k);
                }
            }
        }
        let (mut linhas, mut colunas) = (0, 0);
        match interno {
            Some(cp) => {
                for (dl, dc, cel) in &cp.celulas {
                    let (nl, nc) = (l + dl, c + dc);
                    if nl >= MAX_LINHAS || nc >= MAX_COLUNAS {
                        continue;
                    }
                    let entrada = match &cel.entrada {
                        Entrada::Formula(f) if recortar.is_none() => match formula::ler(f, Lingua::Xlsx) {
                            Ok(e) => Entrada::Formula(formula::escrever(&formula::deslocar(&e, l as i64 - cp.l as i64, c as i64 - cp.c as i64), Lingua::Xlsx)),
                            Err(_) => cel.entrada.clone(),
                        },
                        outra => outra.clone(),
                    };
                    self.dados.abas[a].celulas.insert((nl, nc), Celula { entrada, estilo: cel.estilo });
                    linhas = linhas.max(dl + 1);
                    colunas = colunas.max(dc + 1);
                }
            }
            None => {
                for (dl, linha) in normal.trim_end_matches('\n').split('\n').enumerate() {
                    for (dc, valor) in linha.split('\t').enumerate() {
                        let (nl, nc) = (l + dl as u32, c + dc as u32);
                        if nl >= MAX_LINHAS || nc >= MAX_COLUNAS {
                            continue;
                        }
                        let (entrada, formato) = interpretar(valor).unwrap_or((Some(Entrada::Texto(valor.into())), None));
                        match entrada {
                            None => {
                                self.dados.abas[a].celulas.remove(&(nl, nc));
                            }
                            Some(e) => {
                                let estilo = match formato {
                                    Some(f) => self.id_estilo(Estilo { formato: f, ..Default::default() }),
                                    None => 0,
                                };
                                self.dados.abas[a].celulas.insert((nl, nc), Celula { entrada: e, estilo });
                            }
                        }
                        linhas = linhas.max(dl as u32 + 1);
                        colunas = colunas.max(dc as u32 + 1);
                    }
                }
            }
        }
        if recortar.is_some() {
            self.copiado = None;
        }
        self.recalcular();
        Ok((linhas, colunas))
    }

    /// Insere (qtd > 0) ou apaga (qtd < 0) linhas ou colunas a partir de `em`, ajustando fórmulas de todas as abas.
    pub fn mudar_linhas_colunas(&mut self, a: usize, eixo: Eixo, em: u32, qtd: i64) -> Result<(), String> {
        let nome = self.aba(a)?.nome.clone();
        self.guardar();
        let max = if eixo == Eixo::Linha { MAX_LINHAS } else { MAX_COLUNAS };
        let nova_pos = |v: u32| -> Option<u32> {
            if v < em {
                Some(v)
            } else if qtd < 0 && (v as i64) < em as i64 - qtd {
                None
            } else {
                let n = v as i64 + qtd;
                (n < max as i64).then_some(n as u32)
            }
        };
        let aba = &mut self.dados.abas[a];
        let antigas = std::mem::take(&mut aba.celulas);
        for ((l, c), cel) in antigas {
            let v = if eixo == Eixo::Linha { l } else { c };
            if let Some(n) = nova_pos(v) {
                aba.celulas.insert(if eixo == Eixo::Linha { (n, c) } else { (l, n) }, cel);
            }
        }
        if eixo == Eixo::Coluna {
            let antigas = std::mem::take(&mut aba.larguras);
            for (c, w) in antigas {
                if let Some(n) = nova_pos(c) {
                    aba.larguras.insert(n, w);
                }
            }
        } else {
            let antigas = std::mem::take(&mut aba.alturas);
            for (l, h) in antigas {
                if let Some(n) = nova_pos(l) {
                    aba.alturas.insert(n, h);
                }
            }
        }
        // blocos mesclados andam junto (e somem se perderem uma ponta)
        let antigas = std::mem::take(&mut aba.mescladas);
        for (l1, c1, l2, c2) in antigas {
            let m = if eixo == Eixo::Linha { nova_pos(l1).zip(nova_pos(l2)).map(|(x, y)| (x, c1, y, c2)) } else { nova_pos(c1).zip(nova_pos(c2)).map(|(x, y)| (l1, x, l2, y)) };
            if let Some(m) = m { aba.mescladas.push(m); }
        }
        for (i, outra) in self.dados.abas.iter_mut().enumerate() {
            let nome_formula = outra.nome.clone();
            for cel in outra.celulas.values_mut() {
                if let Entrada::Formula(f) = &cel.entrada {
                    if let Ok(e) = formula::ler(f, Lingua::Xlsx) {
                        cel.entrada = Entrada::Formula(formula::escrever(&formula::ajustar(&e, &nome_formula, &nome, eixo, em, qtd), Lingua::Xlsx));
                    }
                }
            }
            if i == a {
                for g in &mut outra.graficos {
                    if let Ok(e) = formula::ler(&g.intervalo, Lingua::Xlsx) {
                        if let Expr::Ref(n) = formula::ajustar(&e, &nome, &nome, eixo, em, qtd) {
                            g.intervalo = formula::ref_texto(&n);
                        }
                    }
                }
            }
        }
        self.recalcular();
        Ok(())
    }

    pub fn nova_aba(&mut self) -> usize {
        self.guardar();
        let nome = (1..).map(|i| format!("Planilha{i}")).find(|n| !self.dados.abas.iter().any(|a| a.nome.eq_ignore_ascii_case(n))).unwrap();
        self.dados.abas.push(Aba::nova(&nome));
        self.dados.abas.len() - 1
    }

    fn em_todas_formulas(&mut self, f: impl Fn(&Expr) -> Expr) {
        for aba in &mut self.dados.abas {
            for cel in aba.celulas.values_mut() {
                if let Entrada::Formula(x) = &cel.entrada {
                    if let Ok(e) = formula::ler(x, Lingua::Xlsx) {
                        cel.entrada = Entrada::Formula(formula::escrever(&f(&e), Lingua::Xlsx));
                    }
                }
            }
        }
    }

    pub fn renomear_aba(&mut self, a: usize, novo: &str) -> Result<(), String> {
        let novo = novo.trim();
        if novo.is_empty() || novo.chars().count() > 31 || novo.contains(['[', ']', ':', '*', '?', '/', '\\']) {
            return Err("nome de aba inválido (até 31 letras, sem [ ] : * ? / \\)".into());
        }
        if self.dados.abas.iter().enumerate().any(|(i, x)| i != a && x.nome.eq_ignore_ascii_case(novo)) {
            return Err("já existe uma aba com esse nome".into());
        }
        let antigo = self.aba(a)?.nome.clone();
        self.guardar();
        self.em_todas_formulas(|e| formula::renomear_aba(e, &antigo, novo));
        self.dados.abas[a].nome = novo.to_string();
        self.recalcular();
        Ok(())
    }

    pub fn apagar_aba(&mut self, a: usize) -> Result<(), String> {
        if self.dados.abas.len() <= 1 {
            return Err("a planilha precisa de pelo menos uma aba".into());
        }
        let nome = self.aba(a)?.nome.clone();
        self.guardar();
        self.dados.abas.remove(a);
        self.em_todas_formulas(|e| formula::sem_aba(e, &nome));
        self.recalcular();
        Ok(())
    }

    /// Fórmula de AutoSoma para (l, c): soma os números logo acima (ou à esquerda).
    pub fn autosoma(&self, a: usize, l: u32, c: u32) -> String {
        let num = |l: u32, c: u32| matches!(self.valor(a, l, c), Valor::Num(_));
        let mut i = l;
        while i > 0 && num(i - 1, c) {
            i -= 1;
        }
        if i < l {
            return format!("=SOMA({}:{})", endereco::nome(i, c), endereco::nome(l - 1, c));
        }
        let mut j = c;
        while j > 0 && num(l, j - 1) {
            j -= 1;
        }
        if j < c {
            return format!("=SOMA({}:{})", endereco::nome(l, j), endereco::nome(l, c - 1));
        }
        "=SOMA()".into()
    }

    pub fn criar_grafico(&mut self, a: usize, intervalo: &str, tipo: &str, x: f64, y: f64) -> Result<u32, String> {
        ler_intervalo(intervalo).ok_or("selecione as células com os dados")?;
        self.aba(a)?;
        self.guardar();
        let id = self.dados.proximo_grafico.max(1);
        self.dados.proximo_grafico = id + 1;
        self.dados.abas[a].graficos.push(Grafico { id, tipo: tipo.into(), titulo: String::new(), intervalo: intervalo.to_uppercase(), x, y, largura: 480.0, altura: 300.0 });
        Ok(id)
    }

    pub fn mudar_grafico(&mut self, a: usize, g: Grafico) -> Result<(), String> {
        self.aba(a)?;
        let i = self.dados.abas[a].graficos.iter().position(|x| x.id == g.id).ok_or("esse gráfico não existe mais")?;
        if ler_intervalo(&g.intervalo).is_none() {
            return Err("intervalo inválido".into());
        }
        self.guardar();
        self.dados.abas[a].graficos[i] = g;
        Ok(())
    }

    pub fn apagar_grafico(&mut self, a: usize, id: u32) -> Result<(), String> {
        self.aba(a)?;
        self.guardar();
        self.dados.abas[a].graficos.retain(|g| g.id != id);
        Ok(())
    }

    /// Dados do gráfico: rótulos e séries. Dados em colunas (mais linhas que colunas) ou em linhas.
    /// A primeira linha (ou coluna) com texto vira nome das séries; a primeira coluna (ou linha) com texto vira rótulos.
    pub fn series(&self, a: usize, g: &Grafico) -> (Vec<String>, Vec<(String, Vec<f64>)>) {
        let Some((l1, c1, l2, c2)) = ler_intervalo(&g.intervalo) else { return (vec![], vec![]) };
        let txt = |l, c| mostrar(&self.valor(a, l, c), &Estilo::default());
        let eh_texto = |l, c| matches!(self.valor(a, l, c), Valor::Texto(_));
        let num = |l, c| self.valor(a, l, c).num().unwrap_or(0.0);
        if l2 - l1 >= c2 - c1 {
            let cab = (c1..=c2).any(|c| eh_texto(l1, c));
            let ini = if cab && l2 > l1 { l1 + 1 } else { l1 };
            let rot = c2 > c1 && (ini..=l2).any(|l| eh_texto(l, c1));
            let primeira = if rot { c1 + 1 } else { c1 };
            let rotulos = (ini..=l2).map(|l| if rot { txt(l, c1) } else { (l - ini + 1).to_string() }).collect();
            let series = (primeira..=c2).map(|c| (if cab { txt(l1, c) } else { endereco::letras(c) }, (ini..=l2).map(|l| num(l, c)).collect())).collect();
            (rotulos, series)
        } else {
            let cab = (l1..=l2).any(|l| eh_texto(l, c1));
            let ini = if cab && c2 > c1 { c1 + 1 } else { c1 };
            let rot = l2 > l1 && (ini..=c2).any(|c| eh_texto(l1, c));
            let primeira = if rot { l1 + 1 } else { l1 };
            let rotulos = (ini..=c2).map(|c| if rot { txt(l1, c) } else { endereco::letras(c) }).collect();
            let series = (primeira..=l2).map(|l| (if cab { txt(l, c1) } else { (l + 1).to_string() }, (ini..=c2).map(|c| num(l, c)).collect())).collect();
            (rotulos, series)
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    fn com(entradas: &[(&str, &str)]) -> Pasta {
        let mut p = Pasta::nova();
        for (end, t) in entradas {
            let (l, c, ..) = endereco::ler(end).unwrap();
            p.definir(0, l, c, t).unwrap();
        }
        p
    }
    fn tela(p: &Pasta, end: &str) -> String {
        let (l, c, ..) = endereco::ler(end).unwrap();
        let est = p.dados.abas[0].celulas.get(&(l, c)).map(|x| p.estilo(x.estilo).clone()).unwrap_or_default();
        mostrar(&p.valor(0, l, c), &est)
    }

    #[test]
    fn digitar_entende_numeros_moeda_porcentagem_e_data() {
        let p = com(&[("A1", "1.234,5"), ("A2", "R$ 10,5"), ("A3", "12,5%"), ("A4", "25/12/2026"), ("A5", "VERDADEIRO"), ("A6", "'0123"), ("A7", "Olá"), ("A8", "-R$ 3")]);
        assert_eq!(tela(&p, "A1"), "1234,5");
        assert_eq!(tela(&p, "A2"), "R$ 10,50");
        assert_eq!(tela(&p, "A3"), "13%");
        assert_eq!(tela(&p, "A4"), "25/12/2026");
        assert_eq!(tela(&p, "A5"), "VERDADEIRO");
        assert_eq!(tela(&p, "A6"), "0123");
        assert_eq!(p.conteudo(0, 5, 0), "'0123");
        assert_eq!(p.conteudo(0, 2, 0), "12,5%");
        assert_eq!(tela(&p, "A7"), "Olá");
        assert_eq!(tela(&p, "A8"), "-R$ 3,00");
    }

    #[test]
    fn formulas_em_portugues_calculam_e_recalculam() {
        let mut p = com(&[("A1", "10"), ("A2", "20"), ("A3", "=SOMA(A1:A2)*2"), ("B1", "=SE(A3>50;\"alto\";\"baixo\")"), ("B2", "=A1/0"), ("B3", "=MÉDIA(A:A)")]);
        assert_eq!(tela(&p, "A3"), "60");
        assert_eq!(tela(&p, "B1"), "alto");
        assert_eq!(tela(&p, "B2"), "#DIV/0!");
        assert_eq!(tela(&p, "B3"), "30");
        assert_eq!(p.conteudo(0, 2, 0), "=SOMA(A1:A2)*2");
        p.definir(0, 0, 0, "1").unwrap();
        assert_eq!(tela(&p, "A3"), "42");
        assert_eq!(tela(&p, "B1"), "baixo");
        assert!(p.definir(0, 3, 0, "=SOMA(A1").unwrap_err().contains("parênteses"));
    }

    #[test]
    fn referencia_circular_vira_erro_e_nao_trava() {
        let p = com(&[("A1", "=B1+1"), ("B1", "=A1+1"), ("C1", "=C1")]);
        assert_eq!(tela(&p, "A1"), "#CIRC!");
        assert_eq!(tela(&p, "C1"), "#CIRC!");
    }

    #[test]
    fn outras_abas_renomear_e_apagar() {
        let mut p = com(&[("A1", "5")]);
        let b = p.nova_aba();
        p.definir(b, 0, 0, "=Planilha1!A1*2").unwrap();
        assert_eq!(mostrar(&p.valor(b, 0, 0), &Estilo::default()), "10");
        p.renomear_aba(0, "Custos").unwrap();
        assert_eq!(p.conteudo(b, 0, 0), "=Custos!A1*2");
        assert!(p.renomear_aba(b, "custos").is_err());
        p.apagar_aba(0).unwrap();
        assert_eq!(mostrar(&p.valor(0, 0, 0), &Estilo::default()), "#REF!");
        assert!(p.apagar_aba(0).is_err());
    }

    #[test]
    fn desfazer_e_refazer() {
        let mut p = com(&[("A1", "1")]);
        p.definir(0, 0, 0, "2").unwrap();
        assert!(p.desfazer());
        assert_eq!(tela(&p, "A1"), "1");
        assert!(p.refazer());
        assert_eq!(tela(&p, "A1"), "2");
    }

    #[test]
    fn copiar_e_colar_ajusta_formulas_e_colar_de_fora_vira_valor() {
        let mut p = com(&[("A1", "1"), ("A2", "2"), ("B1", "=A1*10")]);
        let tsv = p.copiar(0, (0, 1, 0, 1)).unwrap();
        p.colar(0, 1, 1, &tsv, None).unwrap();
        assert_eq!(p.conteudo(0, 1, 1), "=A2*10");
        assert_eq!(tela(&p, "B2"), "20");
        p.colar(0, 4, 0, "3,5\tR$ 2\n=texto", None).unwrap();
        assert_eq!(tela(&p, "A5"), "3,5");
        assert_eq!(tela(&p, "B5"), "R$ 2,00");
    }

    #[test]
    fn inserir_e_apagar_linhas_e_colunas() {
        let mut p = com(&[("A1", "1"), ("A2", "2"), ("A3", "=SOMA(A1:A2)")]);
        p.mudar_linhas_colunas(0, Eixo::Linha, 1, 1).unwrap();
        assert_eq!(p.conteudo(0, 3, 0), "=SOMA(A1:A3)");
        assert_eq!(tela(&p, "A4"), "3");
        p.mudar_linhas_colunas(0, Eixo::Linha, 0, -1).unwrap();
        assert_eq!(p.conteudo(0, 2, 0), "=SOMA(A1:A2)");
        assert_eq!(tela(&p, "A3"), "2");
        p.mudar_linhas_colunas(0, Eixo::Coluna, 0, 1).unwrap();
        assert_eq!(p.conteudo(0, 2, 1), "=SOMA(B1:B2)");
    }

    #[test]
    fn formatar_e_casas_decimais() {
        let mut p = com(&[("A1", "1234,567")]);
        p.formatar(0, (0, 0, 0, 0), &Mudanca { formato: Some(Formato::Moeda), negrito: Some(true), ..Default::default() }).unwrap();
        assert_eq!(tela(&p, "A1"), "R$ 1.234,57");
        p.formatar(0, (0, 0, 0, 0), &Mudanca { mais_casas: Some(1), ..Default::default() }).unwrap();
        assert_eq!(tela(&p, "A1"), "R$ 1.234,567");
        assert!(p.estilo(p.dados.abas[0].celulas[&(0, 0)].estilo).negrito);
        p.formatar(0, (5, 5, 5, 5), &Mudanca { fundo: Some(Some("#ffff00".into())), ..Default::default() }).unwrap();
        assert!(p.dados.abas[0].celulas.contains_key(&(5, 5)), "célula vazia guarda a formatação");
        assert_eq!(formatar_numero(-0.004, 2, true), "0,00");
        assert_eq!(formatar_numero(-1234567.891, 2, true), "-1.234.567,89");
    }

    #[test]
    fn autosoma_acha_os_numeros_acima() {
        let p = com(&[("B2", "1"), ("B3", "2"), ("B4", "3")]);
        assert_eq!(p.autosoma(0, 4, 1), "=SOMA(B2:B4)");
        assert_eq!(p.autosoma(0, 0, 0), "=SOMA()");
    }

    #[test]
    fn series_do_grafico_e_insercao() {
        let mut p = com(&[("A1", "Mês"), ("B1", "Vendas"), ("C1", "Custos"), ("A2", "Jan"), ("B2", "10"), ("C2", "4"), ("A3", "Fev"), ("B3", "15"), ("C3", "6")]);
        let id = p.criar_grafico(0, "A1:C3", "colunas", 10.0, 10.0).unwrap();
        let g = p.dados.abas[0].graficos.iter().find(|g| g.id == id).unwrap().clone();
        let (rot, ser) = p.series(0, &g);
        assert_eq!(rot, ["Jan", "Fev"]);
        assert_eq!(ser, vec![("Vendas".to_string(), vec![10.0, 15.0]), ("Custos".to_string(), vec![4.0, 6.0])]);
        p.mudar_linhas_colunas(0, Eixo::Linha, 0, 1).unwrap();
        assert_eq!(p.dados.abas[0].graficos[0].intervalo, "A2:C4", "o gráfico acompanha a linha inserida");
    }

    #[test]
    fn classificar_mantem_cabecalho_e_linhas_inteiras() {
        let mut p = com(&[("A1", "Nome"), ("B1", "Idade"), ("A2", "Bia"), ("B2", "30"), ("A3", "Ana"), ("B3", "25"), ("A4", "Caio"), ("B4", "41"), ("C4", "=B4*2")]);
        let area = p.regiao(0, 1, 0).unwrap();
        assert_eq!(area, (0, 0, 3, 2));
        assert!(p.classificar(0, area, 1, true).unwrap());
        assert_eq!(tela(&p, "A1"), "Nome");
        assert_eq!((tela(&p, "A2"), tela(&p, "A3"), tela(&p, "A4")), ("Ana".into(), "Bia".into(), "Caio".into()));
        assert_eq!(tela(&p, "C4"), "82");
        p.classificar(0, area, 0, false).unwrap();
        assert_eq!(tela(&p, "A2"), "Caio");
        assert_eq!(tela(&p, "C2"), "82");
    }

    #[test]
    fn formatacao_condicional_e_congelar() {
        let mut p = com(&[("A1", "5"), ("A2", "50"), ("A3", "abc"), ("A4", "abc")]);
        p.definir_regras(0, vec![
            Regra { area: (0, 0, 9, 0), tipo: "maior".into(), a: "10".into(), b: String::new(), fundo: Some("#ffc7ce".into()), cor: None },
            Regra { area: (0, 0, 9, 0), tipo: "duplicado".into(), a: String::new(), b: String::new(), fundo: Some("#ffeb9c".into()), cor: None },
        ]).unwrap();
        p.congelar(0, 1, 0).unwrap();
        let j = p.janela(0, (0, 0, 5, 1)).unwrap();
        let fundo = |l: u32| j.celulas.iter().find(|v| v.l == l).and_then(|v| v.fundo.clone());
        assert_eq!(fundo(0), None);
        assert_eq!(fundo(1).as_deref(), Some("#ffc7ce"));
        assert_eq!(fundo(2).as_deref(), Some("#ffeb9c"));
        assert_eq!(j.congelar, (1, 0));
        assert!(p.desfazer());
        assert_eq!(p.janela(0, (0, 0, 5, 1)).unwrap().congelar, (0, 0));
    }

    #[test]
    fn filtro_esconde_linhas_e_lista_valores() {
        let mut p = com(&[("A1", "Cidade"), ("B1", "Total"), ("A2", "Rio"), ("B2", "10"), ("A3", "Recife"), ("B3", "7"), ("A4", "rio"), ("B4", "3"), ("B5", "1")]);
        p.filtrar(0, Some((0, 0, 4, 1))).unwrap();
        assert_eq!(p.valores_filtro(0, 0).unwrap(), vec!["Recife", "Rio", ""]);
        assert_eq!(p.valores_filtro(0, 1).unwrap(), vec!["1", "3", "7", "10"]);
        p.filtrar_coluna(0, 0, Some(vec!["Rio".into()])).unwrap();
        assert_eq!(p.ocultas(0), vec![2, 4]);
        p.filtrar_coluna(0, 1, Some(vec!["10".into()])).unwrap();
        assert_eq!(p.janela(0, (0, 0, 5, 1)).unwrap().ocultas, vec![2, 3, 4]);
        p.filtrar_coluna(0, 0, None).unwrap();
        assert_eq!(p.ocultas(0), vec![2, 3, 4]);
        assert!(p.filtrar_coluna(0, 5, None).is_err());
        p.filtrar(0, None).unwrap();
        assert!(p.ocultas(0).is_empty());
        assert!(p.desfazer());
        assert_eq!(p.ocultas(0), vec![2, 3, 4]);
    }

    #[test]
    fn mesclar_altura_e_linhas_inseridas() {
        let mut p = com(&[("A1", "Título"), ("B1", "x"), ("A3", "y")]);
        assert_eq!(p.mesclar(0, (0, 0, 0, 2)).unwrap(), (true, true));
        assert_eq!(p.texto_em(0, 0, 1), "");
        assert_eq!(p.texto_em(0, 0, 0), "Título");
        assert!(p.mesclar(0, (0, 0, 0, 0)).is_err() == false); // tocar o bloco desfaz
        assert!(p.dados.abas[0].mescladas.is_empty());
        assert!(p.desfazer());
        assert_eq!(p.dados.abas[0].mescladas, vec![(0, 0, 0, 2)]);
        assert!(p.mesclar(0, (5, 5, 5, 5)).is_err());
        p.altura(0, 2, 40.0).unwrap();
        p.altura(0, 4, 24.0).unwrap();
        assert_eq!(p.janela(0, (0, 0, 5, 3)).unwrap().alturas, vec![(2, 40.0)]);
        p.mudar_linhas_colunas(0, Eixo::Linha, 0, 1).unwrap();
        assert_eq!(p.dados.abas[0].mescladas, vec![(1, 0, 1, 2)]);
        assert_eq!(p.dados.abas[0].alturas.keys().copied().collect::<Vec<_>>(), vec![3]);
        p.mudar_linhas_colunas(0, Eixo::Linha, 1, -1).unwrap();
        assert!(p.dados.abas[0].mescladas.is_empty());
    }

    #[test]
    fn pasta_vai_e_volta_em_json() {
        let p = com(&[("A1", "1"), ("B2", "=A1+1")]);
        let j = serde_json::to_string(&p.dados).unwrap();
        let q = Pasta::de_dados(serde_json::from_str(&j).unwrap());
        assert_eq!(q.dados, p.dados);
        assert_eq!(mostrar(&q.valor(0, 1, 1), &Estilo::default()), "2");
    }
}