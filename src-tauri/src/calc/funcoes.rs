//! Valores e funções das fórmulas (nomes em inglês por dentro, em português na tela).
use super::formula::Erro;
use chrono::{Datelike, Duration, NaiveDate};

/// (nome no .xlsx, nome em português)
pub const NOMES: &[(&str, &str)] = &[
    ("SUM", "SOMA"), ("AVERAGE", "MÉDIA"), ("MIN", "MÍNIMO"), ("MAX", "MÁXIMO"), ("COUNT", "CONT.NÚM"),
    ("COUNTA", "CONT.VALORES"), ("COUNTBLANK", "CONTAR.VAZIO"), ("IF", "SE"), ("IFERROR", "SEERRO"), ("AND", "E"),
    ("OR", "OU"), ("NOT", "NÃO"), ("ROUND", "ARRED"), ("ROUNDUP", "ARREDONDAR.PARA.CIMA"), ("ROUNDDOWN", "ARREDONDAR.PARA.BAIXO"),
    ("INT", "INT"), ("ABS", "ABS"), ("SQRT", "RAIZ"), ("POWER", "POTÊNCIA"), ("MOD", "MOD"), ("PRODUCT", "MULT"),
    ("SUMIF", "SOMASE"), ("COUNTIF", "CONT.SE"), ("AVERAGEIF", "MÉDIASE"), ("SUMIFS", "SOMASES"), ("COUNTIFS", "CONT.SES"),
    ("VLOOKUP", "PROCV"), ("HLOOKUP", "PROCH"), ("INDEX", "ÍNDICE"), ("MATCH", "CORRESP"), ("XLOOKUP", "PROCX"),
    ("CONCATENATE", "CONCATENAR"), ("CONCAT", "CONCAT"), ("LEFT", "ESQUERDA"), ("RIGHT", "DIREITA"), ("MID", "EXT.TEXTO"),
    ("LEN", "NÚM.CARACT"), ("UPPER", "MAIÚSCULA"), ("LOWER", "MINÚSCULA"), ("PROPER", "PRI.MAIÚSCULA"), ("TRIM", "ARRUMAR"),
    ("TEXT", "TEXTO"), ("VALUE", "VALOR"), ("TODAY", "HOJE"), ("NOW", "AGORA"), ("DATE", "DATA"), ("YEAR", "ANO"),
    ("MONTH", "MÊS"), ("DAY", "DIA"), ("WEEKDAY", "DIA.DA.SEMANA"), ("MEDIAN", "MED"), ("STDEV", "DESVPAD"), ("PI", "PI"),
    ("RAND", "ALEATÓRIO"),
];

pub fn sem_acento(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            'Á' | 'À' | 'Â' | 'Ã' => 'A',
            'É' | 'Ê' => 'E',
            'Í' => 'I',
            'Ó' | 'Ô' | 'Õ' => 'O',
            'Ú' | 'Ü' => 'U',
            'Ç' => 'C',
            o => o,
        })
        .collect()
}

/// Nome digitado em português (com ou sem acento) para o do .xlsx. Desconhecido fica como veio.
pub fn nome_xlsx(pt: &str) -> String {
    let p = sem_acento(&pt.to_uppercase());
    NOMES
        .iter()
        .find(|(x, n)| sem_acento(n) == p || *x == p)
        .map(|(x, _)| x.to_string())
        .unwrap_or_else(|| pt.to_uppercase())
}

pub fn nome_pt(x: &str) -> String {
    NOMES.iter().find(|(n, _)| *n == x).map(|(_, p)| p.to_string()).unwrap_or_else(|| x.to_string())
}

pub fn conhecida(x: &str) -> bool {
    NOMES.iter().any(|(n, _)| *n == x)
}

#[derive(Clone, Debug, PartialEq)]
pub enum Valor {
    Vazio,
    Num(f64),
    Texto(String),
    Bool(bool),
    Erro(Erro),
}

/// Argumento de função: um valor ou um bloco de células (linhas x colunas).
#[derive(Clone, Debug)]
pub enum Arg {
    V(Valor),
    M(Vec<Vec<Valor>>),
}

impl Arg {
    fn valor(&self) -> Valor {
        match self {
            Arg::V(v) => v.clone(),
            Arg::M(m) => m.first().and_then(|l| l.first()).cloned().unwrap_or(Valor::Vazio),
        }
    }
    fn todos(&self) -> Vec<Valor> {
        match self {
            Arg::V(v) => vec![v.clone()],
            Arg::M(m) => m.iter().flatten().cloned().collect(),
        }
    }
    fn matriz(&self) -> Vec<Vec<Valor>> {
        match self {
            Arg::V(v) => vec![vec![v.clone()]],
            Arg::M(m) => m.clone(),
        }
    }
}

/// Número escrito em português ("1.234,5") ou inglês ("1234.5"), com %.
pub fn ler_numero(s: &str) -> Option<f64> {
    let t = s.trim();
    if t.is_empty() {
        return None;
    }
    let (t, pct) = match t.strip_suffix('%') {
        Some(x) => (x.trim(), true),
        None => (t, false),
    };
    let n = if t.contains(',') {
        t.replace('.', "").replace(',', ".").parse::<f64>().ok()
    } else if t.matches('.').count() > 1 || (t.contains('.') && t.split('.').nth(1).is_some_and(|d| d.len() == 3) && !t.starts_with("0.")) {
        // 1.234 ou 1.234.567: milhar brasileiro
        t.replace('.', "").parse().ok()
    } else {
        t.parse().ok()
    }?;
    Some(if pct { n / 100.0 } else { n })
}

impl Valor {
    pub fn num(&self) -> Result<f64, Erro> {
        match self {
            Valor::Vazio => Ok(0.0),
            Valor::Num(n) => Ok(*n),
            Valor::Bool(b) => Ok(if *b { 1.0 } else { 0.0 }),
            Valor::Texto(s) => ler_numero(s).ok_or(Erro::Valor),
            Valor::Erro(e) => Err(*e),
        }
    }
    pub fn texto(&self) -> Result<String, Erro> {
        match self {
            Valor::Vazio => Ok(String::new()),
            Valor::Num(n) => Ok(geral(*n)),
            Valor::Texto(s) => Ok(s.clone()),
            Valor::Bool(b) => Ok(if *b { "VERDADEIRO" } else { "FALSO" }.into()),
            Valor::Erro(e) => Err(*e),
        }
    }
    pub fn logico(&self) -> Result<bool, Erro> {
        match self {
            Valor::Bool(b) => Ok(*b),
            Valor::Texto(s) => match s.to_uppercase().as_str() {
                "VERDADEIRO" | "TRUE" => Ok(true),
                "FALSO" | "FALSE" => Ok(false),
                _ => Err(Erro::Valor),
            },
            outro => outro.num().map(|n| n != 0.0),
        }
    }
}

/// Número no formato "Geral" em português: até 10 algarismos, vírgula decimal.
pub fn geral(n: f64) -> String {
    if !n.is_finite() {
        return Erro::Num.pt().into();
    }
    if n == 0.0 {
        return "0".into();
    }
    let a = n.abs();
    let s = if a >= 1e11 || a < 1e-9 {
        let e = format!("{n:.4E}");
        let (m, x) = e.split_once('E').unwrap_or((&e, "0"));
        let m = m.trim_end_matches('0').trim_end_matches('.');
        let x: i32 = x.parse().unwrap_or(0);
        format!("{m}E{}{:02}", if x < 0 { "-" } else { "+" }, x.abs())
    } else {
        let digitos = 10 - (a.log10().floor() as i32 + 1).max(1);
        let s = format!("{:.*}", digitos.max(0) as usize, n);
        if s.contains('.') { s.trim_end_matches('0').trim_end_matches('.').to_string() } else { s }
    };
    s.replace('.', ",")
}

// ---------- datas (série do Excel: 1 = 01/01/1900) ----------

pub fn data_para_serie(d: NaiveDate) -> f64 {
    (d - NaiveDate::from_ymd_opt(1899, 12, 30).unwrap()).num_days() as f64
}

pub fn serie_para_data(s: f64) -> Option<NaiveDate> {
    NaiveDate::from_ymd_opt(1899, 12, 30)?.checked_add_signed(Duration::days(s.floor() as i64))
}

// ---------- critérios (SOMASE, CONT.SE…) ----------

fn curinga(padrao: &str, texto: &str) -> bool {
    let p: Vec<char> = padrao.to_lowercase().chars().collect();
    let t: Vec<char> = texto.to_lowercase().chars().collect();
    fn casa(p: &[char], t: &[char]) -> bool {
        match (p.first(), t.first()) {
            (None, None) => true,
            (Some('*'), _) => casa(&p[1..], t) || (!t.is_empty() && casa(p, &t[1..])),
            (Some('?'), Some(_)) => casa(&p[1..], &t[1..]),
            (Some(a), Some(b)) if a == b => casa(&p[1..], &t[1..]),
            _ => false,
        }
    }
    casa(&p, &t)
}

pub fn atende(v: &Valor, criterio: &Valor) -> bool {
    let (op, alvo): (&str, Valor) = match criterio {
        Valor::Texto(s) => {
            let ops = [">=", "<=", "<>", ">", "<", "="];
            match ops.iter().find(|o| s.starts_with(**o)) {
                Some(o) => {
                    let resto = &s[o.len()..];
                    (o, ler_numero(resto).map(Valor::Num).unwrap_or(Valor::Texto(resto.into())))
                }
                None => ("=", ler_numero(s).map(Valor::Num).unwrap_or(Valor::Texto(s.clone()))),
            }
        }
        outro => ("=", outro.clone()),
    };
    let cmp = match (v, &alvo) {
        (Valor::Num(a), Valor::Num(b)) => a.partial_cmp(b),
        (Valor::Texto(a), Valor::Texto(b)) if op == "=" || op == "<>" => {
            let igual = curinga(b, a);
            return if op == "=" { igual } else { !igual };
        }
        (Valor::Texto(a), Valor::Texto(b)) => Some(a.to_lowercase().cmp(&b.to_lowercase())),
        (Valor::Bool(a), Valor::Bool(b)) => Some(a.cmp(b)),
        (Valor::Vazio, Valor::Texto(b)) if b.is_empty() => return op == "=",
        _ => return op == "<>",
    };
    let Some(o) = cmp else { return false };
    use std::cmp::Ordering::*;
    match op {
        "=" => o == Equal,
        "<>" => o != Equal,
        ">" => o == Greater,
        "<" => o == Less,
        ">=" => o != Less,
        _ => o != Greater,
    }
}

// ---------- comparação (=, <, PROCV…) ----------

/// Compara como o Excel: números < textos < lógicos; texto sem diferenciar maiúsculas.
pub fn comparar(a: &Valor, b: &Valor) -> std::cmp::Ordering {
    let ordem = |v: &Valor| match v {
        Valor::Num(_) | Valor::Vazio => 0,
        Valor::Texto(_) => 1,
        Valor::Bool(_) => 2,
        Valor::Erro(_) => 3,
    };
    match (a, b) {
        (Valor::Num(_) | Valor::Vazio, Valor::Num(_) | Valor::Vazio) => a.num().unwrap_or(0.0).partial_cmp(&b.num().unwrap_or(0.0)).unwrap_or(std::cmp::Ordering::Equal),
        (Valor::Texto(x), Valor::Texto(y)) => x.to_lowercase().cmp(&y.to_lowercase()),
        (Valor::Bool(x), Valor::Bool(y)) => x.cmp(y),
        _ => ordem(a).cmp(&ordem(b)),
    }
}

// ---------- funções ----------

macro_rules! tenta {
    ($e:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => return Valor::Erro(e),
        }
    };
}

/// Números de todos os argumentos: valores diretos convertem (texto inválido é erro);
/// em blocos de células só contam os números.
fn numeros(args: &[Arg]) -> Result<Vec<f64>, Erro> {
    let mut v = vec![];
    for a in args {
        match a {
            Arg::V(Valor::Vazio) => {}
            Arg::V(x) => v.push(x.num()?),
            Arg::M(m) => {
                for x in m.iter().flatten() {
                    match x {
                        Valor::Num(n) => v.push(*n),
                        Valor::Erro(e) => return Err(*e),
                        _ => {}
                    }
                }
            }
        }
    }
    Ok(v)
}

fn arred(n: f64, casas: i32, modo: i8) -> f64 {
    let f = 10f64.powi(casas);
    let x = n * f;
    let r = match modo {
        0 => (x.abs() + 1e-9).round() * x.signum(),
        1 => x.abs().ceil() * x.signum(),
        _ => x.abs().floor() * x.signum(),
    };
    r / f
}

fn procura_exata(lista: &[Valor], alvo: &Valor) -> Option<usize> {
    lista.iter().position(|v| match (v, alvo) {
        (Valor::Texto(a), Valor::Texto(b)) => curinga(b, a),
        _ => comparar(v, alvo) == std::cmp::Ordering::Equal && std::mem::discriminant(v) == std::mem::discriminant(alvo),
    })
}

/// Maior posição com valor <= alvo (lista em ordem crescente).
fn procura_aprox(lista: &[Valor], alvo: &Valor) -> Option<usize> {
    let mut achou = None;
    for (i, v) in lista.iter().enumerate() {
        if matches!(v, Valor::Vazio) {
            continue;
        }
        if comparar(v, alvo) != std::cmp::Ordering::Greater {
            achou = Some(i);
        } else {
            break;
        }
    }
    achou
}

fn criterios_pares(args: &[Arg], ini: usize) -> Result<Vec<(Vec<Valor>, Valor)>, Erro> {
    if (args.len() - ini) % 2 != 0 {
        return Err(Erro::Valor);
    }
    Ok(args[ini..].chunks(2).map(|p| (p[0].todos(), p[1].valor())).collect())
}

fn texto_formatado(v: f64, f: &str) -> String {
    let fl = f.to_lowercase();
    if fl.contains('d') || fl.contains('a') || fl.contains('y') || fl.contains("mm/") {
        let Some(d) = serie_para_data(v) else { return geral(v) };
        return fl
            .replace("dd", &format!("{:02}", d.day()))
            .replace("aaaa", &d.year().to_string())
            .replace("yyyy", &d.year().to_string())
            .replace("mm", &format!("{:02}", d.month()))
            .replace("aa", &format!("{:02}", d.year() % 100));
    }
    let pct = f.contains('%');
    let n = if pct { v * 100.0 } else { v };
    // decimais: depois da última vírgula; sem vírgula, depois do ponto só se ali houver zeros (0.00); senão o ponto é milhar (#.##0)
    let casas = match (f.rsplit_once(','), f.rsplit_once('.')) {
        (Some((_, d)), _) => d.chars().filter(|c| *c == '0').count(),
        (None, Some((_, d))) if !d.contains('#') && d.chars().all(|c| c == '0' || c == '%') => d.chars().filter(|c| *c == '0').count(),
        _ => 0,
    };
    let milhar = f.contains("#.##") || f.contains("#,##");
    format!("{}{}", super::pasta::formatar_numero(n, casas, milhar), if pct { "%" } else { "" })
}

/// Chama a função `nome` (do .xlsx). SE, SEERRO, E e OU chegam já avaliados aqui.
pub fn chamar(nome: &str, args: &[Arg], hoje: f64, agora: f64, sorteio: f64) -> Valor {
    let n = args.len();
    let arg_num = |i: usize| -> Result<f64, Erro> { args.get(i).map(|a| a.valor().num()).unwrap_or(Err(Erro::Valor)) };
    let arg_txt = |i: usize| -> Result<String, Erro> { args.get(i).map(|a| a.valor().texto()).unwrap_or(Err(Erro::Valor)) };
    let opc_num = |i: usize, padrao: f64| -> Result<f64, Erro> {
        match args.get(i).map(|a| a.valor()) {
            None | Some(Valor::Vazio) => Ok(padrao),
            Some(v) => v.num(),
        }
    };
    match nome {
        "SUM" => Valor::Num(tenta!(numeros(args)).iter().sum()),
        "PRODUCT" => Valor::Num(tenta!(numeros(args)).iter().product()),
        "AVERAGE" => {
            let v = tenta!(numeros(args));
            if v.is_empty() { Valor::Erro(Erro::Div0) } else { Valor::Num(v.iter().sum::<f64>() / v.len() as f64) }
        }
        "MIN" => Valor::Num(tenta!(numeros(args)).into_iter().reduce(f64::min).unwrap_or(0.0)),
        "MAX" => Valor::Num(tenta!(numeros(args)).into_iter().reduce(f64::max).unwrap_or(0.0)),
        "MEDIAN" => {
            let mut v = tenta!(numeros(args));
            if v.is_empty() {
                return Valor::Erro(Erro::Num);
            }
            v.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let m = v.len() / 2;
            Valor::Num(if v.len() % 2 == 1 { v[m] } else { (v[m - 1] + v[m]) / 2.0 })
        }
        "STDEV" => {
            let v = tenta!(numeros(args));
            if v.len() < 2 {
                return Valor::Erro(Erro::Div0);
            }
            let m = v.iter().sum::<f64>() / v.len() as f64;
            Valor::Num((v.iter().map(|x| (x - m).powi(2)).sum::<f64>() / (v.len() - 1) as f64).sqrt())
        }
        "COUNT" => Valor::Num(args.iter().flat_map(|a| a.todos()).filter(|v| matches!(v, Valor::Num(_))).count() as f64),
        "COUNTA" => Valor::Num(args.iter().flat_map(|a| a.todos()).filter(|v| !matches!(v, Valor::Vazio)).count() as f64),
        "COUNTBLANK" => Valor::Num(args.iter().flat_map(|a| a.todos()).filter(|v| matches!(v, Valor::Vazio) || *v == Valor::Texto(String::new())).count() as f64),
        "AND" | "OR" => {
            let mut v = vec![];
            for x in args.iter().flat_map(|a| a.todos()) {
                if !matches!(x, Valor::Vazio) {
                    v.push(tenta!(x.logico()));
                }
            }
            if v.is_empty() {
                return Valor::Erro(Erro::Valor);
            }
            Valor::Bool(if nome == "AND" { v.iter().all(|b| *b) } else { v.iter().any(|b| *b) })
        }
        "NOT" => Valor::Bool(!tenta!(args.first().map(|a| a.valor().logico()).unwrap_or(Err(Erro::Valor)))),
        "ROUND" | "ROUNDUP" | "ROUNDDOWN" => {
            let modo = match nome { "ROUND" => 0, "ROUNDUP" => 1, _ => -1 };
            Valor::Num(arred(tenta!(arg_num(0)), tenta!(opc_num(1, 0.0)) as i32, modo))
        }
        "INT" => Valor::Num(tenta!(arg_num(0)).floor()),
        "ABS" => Valor::Num(tenta!(arg_num(0)).abs()),
        "SQRT" => {
            let x = tenta!(arg_num(0));
            if x < 0.0 { Valor::Erro(Erro::Num) } else { Valor::Num(x.sqrt()) }
        }
        "POWER" => Valor::Num(tenta!(arg_num(0)).powf(tenta!(arg_num(1)))),
        "MOD" => {
            let (a, b) = (tenta!(arg_num(0)), tenta!(arg_num(1)));
            if b == 0.0 { Valor::Erro(Erro::Div0) } else { Valor::Num(a - b * (a / b).floor()) }
        }
        "PI" => Valor::Num(std::f64::consts::PI),
        "RAND" => Valor::Num(sorteio),
        "SUMIF" | "COUNTIF" | "AVERAGEIF" => {
            if n < 2 {
                return Valor::Erro(Erro::Valor);
            }
            let faixa = args[0].todos();
            let crit = args[1].valor();
            let somar = if n > 2 { args[2].todos() } else { faixa.clone() };
            let escolhidos: Vec<&Valor> = faixa.iter().zip(somar.iter()).filter(|(f, _)| atende(f, &crit)).map(|(_, s)| s).collect();
            match nome {
                "COUNTIF" => Valor::Num(escolhidos.len() as f64),
                _ => {
                    let nums: Vec<f64> = escolhidos.iter().filter_map(|v| if let Valor::Num(x) = v { Some(*x) } else { None }).collect();
                    if nome == "SUMIF" {
                        Valor::Num(nums.iter().sum())
                    } else if nums.is_empty() {
                        Valor::Erro(Erro::Div0)
                    } else {
                        Valor::Num(nums.iter().sum::<f64>() / nums.len() as f64)
                    }
                }
            }
        }
        "SUMIFS" | "COUNTIFS" => {
            let (base, ini) = if nome == "SUMIFS" { (args.first().map(|a| a.todos()).unwrap_or_default(), 1) } else { (vec![], 0) };
            let pares = tenta!(criterios_pares(args, ini));
            let tam = pares.first().map(|p| p.0.len()).unwrap_or(0);
            let ok = |i: usize| pares.iter().all(|(f, c)| f.get(i).is_some_and(|v| atende(v, c)));
            if nome == "COUNTIFS" {
                Valor::Num((0..tam).filter(|i| ok(*i)).count() as f64)
            } else {
                Valor::Num((0..base.len()).filter(|i| ok(*i)).filter_map(|i| if let Valor::Num(x) = base[i] { Some(x) } else { None }).sum())
            }
        }
        "VLOOKUP" | "HLOOKUP" => {
            if n < 3 {
                return Valor::Erro(Erro::Valor);
            }
            let alvo = args[0].valor();
            let mut tab = args[1].matriz();
            if nome == "HLOOKUP" {
                // transpõe: cada coluna vira linha
                let cols = tab.first().map(|l| l.len()).unwrap_or(0);
                tab = (0..cols).map(|c| tab.iter().map(|l| l.get(c).cloned().unwrap_or(Valor::Vazio)).collect()).collect();
            }
            let idx = tenta!(arg_num(2)) as usize;
            let aprox = match args.get(3).map(|a| a.valor()) {
                None | Some(Valor::Vazio) => true,
                Some(v) => tenta!(v.logico()),
            };
            if idx < 1 || tab.first().map(|l| l.len()).unwrap_or(0) < idx {
                return Valor::Erro(Erro::Ref);
            }
            let chaves: Vec<Valor> = tab.iter().map(|l| l[0].clone()).collect();
            let achou = if aprox { procura_aprox(&chaves, &alvo) } else { procura_exata(&chaves, &alvo) };
            achou.map(|i| tab[i][idx - 1].clone()).unwrap_or(Valor::Erro(Erro::Nd))
        }
        "MATCH" => {
            if n < 2 {
                return Valor::Erro(Erro::Valor);
            }
            let tipo = tenta!(opc_num(2, 1.0));
            let lista = args[1].todos();
            let alvo = args[0].valor();
            let achou = if tipo == 0.0 { procura_exata(&lista, &alvo) } else { procura_aprox(&lista, &alvo) };
            achou.map(|i| Valor::Num((i + 1) as f64)).unwrap_or(Valor::Erro(Erro::Nd))
        }
        "INDEX" => {
            let m = match args.first() {
                Some(a) => a.matriz(),
                None => return Valor::Erro(Erro::Valor),
            };
            let (l, c) = (tenta!(opc_num(1, 0.0)) as usize, tenta!(opc_num(2, 0.0)) as usize);
            let (l, c) = if m.len() == 1 && n == 2 { (1, l) } else { (l, c.max(1)) };
            m.get(l.wrapping_sub(1)).and_then(|x| x.get(c.wrapping_sub(1))).cloned().unwrap_or(Valor::Erro(Erro::Ref))
        }
        "XLOOKUP" => {
            if n < 3 {
                return Valor::Erro(Erro::Valor);
            }
            let chaves = args[1].todos();
            let saida = args[2].todos();
            match procura_exata(&chaves, &args[0].valor()) {
                Some(i) => saida.get(i).cloned().unwrap_or(Valor::Erro(Erro::Ref)),
                None => args.get(3).map(|a| a.valor()).unwrap_or(Valor::Erro(Erro::Nd)),
            }
        }
        "CONCATENATE" | "CONCAT" => {
            let mut s = String::new();
            for v in args.iter().flat_map(|a| a.todos()) {
                s.push_str(&tenta!(v.texto()));
            }
            Valor::Texto(s)
        }
        "LEFT" | "RIGHT" => {
            let t: Vec<char> = tenta!(arg_txt(0)).chars().collect();
            let k = (tenta!(opc_num(1, 1.0)).max(0.0) as usize).min(t.len());
            Valor::Texto(if nome == "LEFT" { t[..k].iter().collect() } else { t[t.len() - k..].iter().collect() })
        }
        "MID" => {
            let t: Vec<char> = tenta!(arg_txt(0)).chars().collect();
            let ini = tenta!(arg_num(1)) as usize;
            let k = tenta!(arg_num(2)).max(0.0) as usize;
            if ini < 1 {
                return Valor::Erro(Erro::Valor);
            }
            Valor::Texto(t.iter().skip(ini - 1).take(k).collect())
        }
        "LEN" => Valor::Num(tenta!(arg_txt(0)).chars().count() as f64),
        "UPPER" => Valor::Texto(tenta!(arg_txt(0)).to_uppercase()),
        "LOWER" => Valor::Texto(tenta!(arg_txt(0)).to_lowercase()),
        "PROPER" => {
            let mut nova = true;
            Valor::Texto(tenta!(arg_txt(0)).chars().map(|c| {
                let r = if nova { c.to_uppercase().next().unwrap_or(c) } else { c.to_lowercase().next().unwrap_or(c) };
                nova = !c.is_alphabetic();
                r
            }).collect())
        }
        "TRIM" => Valor::Texto(tenta!(arg_txt(0)).split_whitespace().collect::<Vec<_>>().join(" ")),
        "TEXT" => Valor::Texto(texto_formatado(tenta!(arg_num(0)), &tenta!(arg_txt(1)))),
        "VALUE" => match args.first().map(|a| a.valor()) {
            Some(Valor::Num(x)) => Valor::Num(x),
            Some(v) => ler_numero(&tenta!(v.texto())).map(Valor::Num).unwrap_or(Valor::Erro(Erro::Valor)),
            None => Valor::Erro(Erro::Valor),
        },
        "TODAY" => Valor::Num(hoje),
        "NOW" => Valor::Num(agora),
        "DATE" => {
            let (a, m, d) = (tenta!(arg_num(0)) as i32, tenta!(arg_num(1)) as i32, tenta!(arg_num(2)) as i64);
            let a = if a < 1900 { a + 1900 } else { a };
            let meses = a * 12 + (m - 1);
            NaiveDate::from_ymd_opt(meses.div_euclid(12), (meses.rem_euclid(12) + 1) as u32, 1)
                .map(|base| Valor::Num(data_para_serie(base) + (d - 1) as f64))
                .unwrap_or(Valor::Erro(Erro::Num))
        }
        "YEAR" | "MONTH" | "DAY" | "WEEKDAY" => {
            let Some(d) = serie_para_data(tenta!(arg_num(0))) else { return Valor::Erro(Erro::Num) };
            Valor::Num(match nome {
                "YEAR" => d.year() as f64,
                "MONTH" => d.month() as f64,
                "DAY" => d.day() as f64,
                _ => {
                    let tipo = tenta!(opc_num(1, 1.0)) as i32;
                    let dom0 = d.weekday().num_days_from_sunday() as f64; // domingo = 0
                    match tipo {
                        2 => d.weekday().number_from_monday() as f64,
                        3 => d.weekday().num_days_from_monday() as f64,
                        _ => dom0 + 1.0,
                    }
                }
            })
        }
        _ => Valor::Erro(Erro::Nome),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn n(x: f64) -> Arg {
        Arg::V(Valor::Num(x))
    }
    fn t(x: &str) -> Arg {
        Arg::V(Valor::Texto(x.into()))
    }
    fn col(v: &[Valor]) -> Arg {
        Arg::M(v.iter().map(|x| vec![x.clone()]).collect())
    }
    fn ch(nome: &str, a: &[Arg]) -> Valor {
        chamar(nome, a, 46000.0, 46000.5, 0.5)
    }

    #[test]
    fn nomes_vao_e_voltam_sem_acento() {
        assert_eq!(nome_xlsx("média"), "AVERAGE");
        assert_eq!(nome_xlsx("CONT.NUM"), "COUNT");
        assert_eq!(nome_xlsx("procv"), "VLOOKUP");
        assert_eq!(nome_xlsx("SUM"), "SUM");
        assert_eq!(nome_pt("IFERROR"), "SEERRO");
        assert_eq!(nome_xlsx("INVENTADA"), "INVENTADA");
    }

    #[test]
    fn numeros_em_portugues() {
        assert_eq!(ler_numero("1.234,5"), Some(1234.5));
        assert_eq!(ler_numero("12,5%"), Some(0.125));
        assert_eq!(ler_numero("1.234"), Some(1234.0));
        assert_eq!(ler_numero("0.5"), Some(0.5));
        assert_eq!(ler_numero("abc"), None);
        assert_eq!(geral(1234.5), "1234,5");
        assert_eq!(geral(1.0 / 3.0), "0,333333333");
        assert_eq!(geral(1e15), "1E+15");
    }

    #[test]
    fn soma_media_e_contagens() {
        let faixa = col(&[Valor::Num(1.0), Valor::Texto("x".into()), Valor::Vazio, Valor::Num(5.0)]);
        assert_eq!(ch("SUM", &[faixa.clone(), n(10.0)]), Valor::Num(16.0));
        assert_eq!(ch("AVERAGE", &[faixa.clone()]), Valor::Num(3.0));
        assert_eq!(ch("COUNT", &[faixa.clone()]), Valor::Num(2.0));
        assert_eq!(ch("COUNTA", &[faixa.clone()]), Valor::Num(3.0));
        assert_eq!(ch("COUNTBLANK", &[faixa]), Valor::Num(1.0));
        assert_eq!(ch("AVERAGE", &[col(&[])]), Valor::Erro(Erro::Div0));
        assert_eq!(ch("SUM", &[t("abc")]), Valor::Erro(Erro::Valor));
        assert_eq!(ch("ROUND", &[n(2.345), n(2.0)]), Valor::Num(2.35));
        assert_eq!(ch("ROUNDDOWN", &[n(-2.39), n(1.0)]), Valor::Num(-2.3));
        assert_eq!(ch("MOD", &[n(-3.0), n(2.0)]), Valor::Num(1.0));
    }

    #[test]
    fn criterios_somase_e_contse() {
        let f = col(&[Valor::Num(5.0), Valor::Num(15.0), Valor::Texto("Maçã".into()), Valor::Texto("Manga".into())]);
        let v = col(&[Valor::Num(1.0), Valor::Num(2.0), Valor::Num(3.0), Valor::Num(4.0)]);
        assert_eq!(ch("COUNTIF", &[f.clone(), t(">=10")]), Valor::Num(1.0));
        assert_eq!(ch("SUMIF", &[f.clone(), t("ma*"), v.clone()]), Valor::Num(7.0));
        assert_eq!(ch("SUMIFS", &[v.clone(), f.clone(), t("<>Manga"), v.clone(), t(">1")]), Valor::Num(5.0));
        assert_eq!(ch("COUNTIFS", &[f, t("<10")]), Valor::Num(1.0));
    }

    #[test]
    fn procv_corresp_indice_procx() {
        let tab = Arg::M(vec![
            vec![Valor::Texto("Ana".into()), Valor::Num(30.0)],
            vec![Valor::Texto("Bia".into()), Valor::Num(25.0)],
            vec![Valor::Texto("Caio".into()), Valor::Num(40.0)],
        ]);
        assert_eq!(ch("VLOOKUP", &[t("bia"), tab.clone(), n(2.0), Arg::V(Valor::Bool(false))]), Valor::Num(25.0));
        assert_eq!(ch("VLOOKUP", &[t("Zé"), tab.clone(), n(2.0), Arg::V(Valor::Bool(false))]), Valor::Erro(Erro::Nd));
        assert_eq!(ch("VLOOKUP", &[t("Beto"), tab.clone(), n(2.0)]), Valor::Num(30.0), "aproximado pega o anterior (Ana)");
        let notas = col(&[Valor::Num(0.0), Valor::Num(5.0), Valor::Num(7.0), Valor::Num(9.0)]);
        assert_eq!(ch("MATCH", &[n(8.0), notas.clone()]), Valor::Num(3.0));
        assert_eq!(ch("MATCH", &[n(7.0), notas.clone(), n(0.0)]), Valor::Num(3.0));
        assert_eq!(ch("INDEX", &[tab.clone(), n(3.0), n(2.0)]), Valor::Num(40.0));
        let nomes = col(&[Valor::Texto("Ana".into()), Valor::Texto("Bia".into())]);
        assert_eq!(ch("XLOOKUP", &[t("Bia"), nomes.clone(), col(&[Valor::Num(1.0), Valor::Num(2.0)])]), Valor::Num(2.0));
        assert_eq!(ch("XLOOKUP", &[t("Zé"), nomes, col(&[Valor::Num(1.0), Valor::Num(2.0)]), t("não achou")]), Valor::Texto("não achou".into()));
    }

    #[test]
    fn texto_e_datas() {
        assert_eq!(ch("PROPER", &[t("maria da silva")]), Valor::Texto("Maria Da Silva".into()));
        assert_eq!(ch("MID", &[t("Open Office"), n(6.0), n(3.0)]), Valor::Texto("Off".into()));
        assert_eq!(ch("TRIM", &[t("  a   b ")]), Valor::Texto("a b".into()));
        assert_eq!(ch("CONCATENATE", &[t("R$ "), n(10.5)]), Valor::Texto("R$ 10,5".into()));
        let natal = data_para_serie(NaiveDate::from_ymd_opt(2026, 12, 25).unwrap());
        assert_eq!(ch("DATE", &[n(2026.0), n(12.0), n(25.0)]), Valor::Num(natal));
        assert_eq!(ch("DATE", &[n(2026.0), n(13.0), n(1.0)]), ch("DATE", &[n(2027.0), n(1.0), n(1.0)]), "mês 13 vira janeiro");
        assert_eq!(ch("WEEKDAY", &[n(natal)]), Valor::Num(6.0), "25/12/2026 é sexta");
        assert_eq!(ch("TEXT", &[n(natal), t("dd/mm/aaaa")]), Valor::Texto("25/12/2026".into()));
        assert_eq!(ch("TEXT", &[n(1234.567), t("#.##0,00")]), Valor::Texto("1.234,57".into()));
        assert_eq!(ch("TEXT", &[n(0.256), t("0,0%")]), Valor::Texto("25,6%".into()));
        assert_eq!(ch("YEAR", &[n(natal)]), Valor::Num(2026.0));
        assert_eq!(ch("INVENTADA", &[]), Valor::Erro(Erro::Nome));
    }
}