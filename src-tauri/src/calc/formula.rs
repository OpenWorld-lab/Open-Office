//! Fórmulas: leitura (em português ou no padrão do .xlsx), escrita de volta e ajuste de referências.
use super::endereco::{self, MAX_COLUNAS, MAX_LINHAS};
use super::funcoes::{nome_pt, nome_xlsx};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Erro {
    Div0,
    Valor,
    Ref,
    Nome,
    Nd,
    Num,
    Circ,
}

impl Erro {
    pub fn pt(self) -> &'static str {
        match self {
            Erro::Div0 => "#DIV/0!",
            Erro::Valor => "#VALOR!",
            Erro::Ref => "#REF!",
            Erro::Nome => "#NOME?",
            Erro::Nd => "#N/D",
            Erro::Num => "#NÚM!",
            Erro::Circ => "#CIRC!",
        }
    }
    pub fn xlsx(self) -> &'static str {
        match self {
            Erro::Div0 => "#DIV/0!",
            Erro::Valor => "#VALUE!",
            Erro::Ref | Erro::Circ => "#REF!",
            Erro::Nome => "#NAME?",
            Erro::Nd => "#N/A",
            Erro::Num => "#NUM!",
        }
    }
    pub fn de_texto(s: &str) -> Option<Erro> {
        let u = s.to_uppercase();
        [Erro::Div0, Erro::Valor, Erro::Ref, Erro::Nome, Erro::Nd, Erro::Num, Erro::Circ]
            .into_iter()
            .find(|e| e.pt() == u || e.xlsx() == u)
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Canto {
    pub l: u32,
    pub c: u32,
    pub abs_l: bool,
    pub abs_c: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub enum Alvo {
    Celula(Canto),
    Area(Canto, Canto),
    /// Colunas inteiras (c1, c2, c1 fixa, c2 fixa).
    Colunas(u32, u32, bool, bool),
    /// Linhas inteiras (l1, l2, l1 fixa, l2 fixa).
    Linhas(u32, u32, bool, bool),
}

#[derive(Clone, Debug, PartialEq)]
pub struct Ref {
    pub aba: Option<String>,
    pub alvo: Alvo,
}

impl Ref {
    /// Retângulo coberto: (l1, c1, l2, c2), já em ordem.
    pub fn retangulo(&self) -> (u32, u32, u32, u32) {
        match &self.alvo {
            Alvo::Celula(a) => (a.l, a.c, a.l, a.c),
            Alvo::Area(a, b) => (a.l.min(b.l), a.c.min(b.c), a.l.max(b.l), a.c.max(b.c)),
            Alvo::Colunas(a, b, ..) => (0, *a.min(b), MAX_LINHAS - 1, *a.max(b)),
            Alvo::Linhas(a, b, ..) => (*a.min(b), 0, *a.max(b), MAX_COLUNAS - 1),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Op {
    Soma,
    Sub,
    Mul,
    Div,
    Pot,
    Conc,
    Ig,
    Dif,
    Men,
    Mai,
    MenIg,
    MaiIg,
}

impl Op {
    fn texto(self) -> &'static str {
        match self {
            Op::Soma => "+",
            Op::Sub => "-",
            Op::Mul => "*",
            Op::Div => "/",
            Op::Pot => "^",
            Op::Conc => "&",
            Op::Ig => "=",
            Op::Dif => "<>",
            Op::Men => "<",
            Op::Mai => ">",
            Op::MenIg => "<=",
            Op::MaiIg => ">=",
        }
    }
    fn prec(self) -> u8 {
        match self {
            Op::Ig | Op::Dif | Op::Men | Op::Mai | Op::MenIg | Op::MaiIg => 1,
            Op::Conc => 2,
            Op::Soma | Op::Sub => 3,
            Op::Mul | Op::Div => 4,
            Op::Pot => 5,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Expr {
    Num(f64),
    Texto(String),
    Bool(bool),
    Erro(Erro),
    Ref(Ref),
    Func(String, Vec<Expr>),
    Neg(Box<Expr>),
    Pct(Box<Expr>),
    Bin(Op, Box<Expr>, Box<Expr>),
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Lingua {
    /// Como a pessoa digita: nomes em português, `;` entre argumentos, vírgula decimal.
    Pt,
    /// Como o .xlsx guarda: nomes em inglês, `,` entre argumentos, ponto decimal.
    Xlsx,
}

// ---------- leitura ----------

#[derive(Clone, Debug, PartialEq)]
enum Tok {
    Num(f64),
    Texto(String),
    Bool(bool),
    Erro(Erro),
    Ref(Ref),
    Func(String),
    Op(Op),
    Pct,
    Abre,
    Fecha,
    Sep,
}

fn eh_letra(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '_' || ch == '.' || ch == '$'
}

/// Lê a parte de referência depois de um possível "Aba!": A1, A1:B2, A:A, 1:1.
fn ler_ref(s: &str, aba: Option<String>) -> Option<Ref> {
    let (a, b) = match s.split_once(':') {
        Some((a, b)) => (a, Some(b)),
        None => (s, None),
    };
    let canto = |x: &str| endereco::ler(x).map(|(l, c, abs_l, abs_c)| Canto { l, c, abs_l, abs_c });
    let col = |x: &str| {
        let abs = x.starts_with('$');
        endereco::coluna(x.trim_start_matches('$')).map(|c| (c, abs))
    };
    let lin = |x: &str| {
        let abs = x.starts_with('$');
        let n: u32 = x.trim_start_matches('$').parse().ok()?;
        (n >= 1 && n <= MAX_LINHAS).then_some((n - 1, abs))
    };
    let alvo = match b {
        None => Alvo::Celula(canto(a)?),
        Some(b) => {
            if let (Some(x), Some(y)) = (canto(a), canto(b)) {
                Alvo::Area(x, y)
            } else if let (Some(x), Some(y)) = (col(a), col(b)) {
                Alvo::Colunas(x.0, y.0, x.1, y.1)
            } else if let (Some(x), Some(y)) = (lin(a), lin(b)) {
                Alvo::Linhas(x.0, y.0, x.1, y.1)
            } else {
                return None;
            }
        }
    };
    Some(Ref { aba, alvo })
}

fn tokenizar(f: &str, lingua: Lingua) -> Result<Vec<Tok>, String> {
    let ch: Vec<char> = f.chars().collect();
    let dec = if lingua == Lingua::Pt { ',' } else { '.' };
    let sep = if lingua == Lingua::Pt { ';' } else { ',' };
    let mut i = 0;
    let mut toks = vec![];
    let pega_ref_run = |i: &mut usize| -> String {
        let ini = *i;
        while *i < ch.len() && (eh_letra(ch[*i]) || (ch[*i] == ':' && *i + 1 < ch.len() && eh_letra(ch[*i + 1]))) {
            *i += 1;
        }
        ch[ini..*i].iter().collect()
    };
    while i < ch.len() {
        let c = ch[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '"' {
            let mut s = String::new();
            i += 1;
            loop {
                match ch.get(i) {
                    None => return Err("faltou fechar as aspas".into()),
                    Some('"') if ch.get(i + 1) == Some(&'"') => {
                        s.push('"');
                        i += 2;
                    }
                    Some('"') => {
                        i += 1;
                        break;
                    }
                    Some(x) => {
                        s.push(*x);
                        i += 1;
                    }
                }
            }
            toks.push(Tok::Texto(s));
            continue;
        }
        if c == '#' {
            let resto: String = ch[i..].iter().collect();
            let achado = [Erro::Div0, Erro::Valor, Erro::Ref, Erro::Nome, Erro::Nd, Erro::Num, Erro::Circ]
                .into_iter()
                .flat_map(|e| [(e, e.pt()), (e, e.xlsx())])
                .find(|(_, t)| resto.to_uppercase().starts_with(t));
            let Some((e, t)) = achado else { return Err("erro desconhecido".into()) };
            toks.push(Tok::Erro(e));
            i += t.chars().count();
            continue;
        }
        if c == '\'' {
            let mut nome = String::new();
            i += 1;
            loop {
                match ch.get(i) {
                    None => return Err("faltou fechar o nome da aba".into()),
                    Some('\'') if ch.get(i + 1) == Some(&'\'') => {
                        nome.push('\'');
                        i += 2;
                    }
                    Some('\'') => {
                        i += 1;
                        break;
                    }
                    Some(x) => {
                        nome.push(*x);
                        i += 1;
                    }
                }
            }
            if ch.get(i) != Some(&'!') {
                return Err("depois do nome da aba vem !".into());
            }
            i += 1;
            let run = pega_ref_run(&mut i);
            toks.push(Tok::Ref(ler_ref(&run, Some(nome)).ok_or("referência inválida")?));
            continue;
        }
        if c.is_ascii_digit() || (c == dec && ch.get(i + 1).is_some_and(|d| d.is_ascii_digit())) {
            // linhas inteiras: 1:3
            let ini = i;
            let mut j = i;
            while j < ch.len() && ch[j].is_ascii_digit() {
                j += 1;
            }
            if ch.get(j) == Some(&':') && ch.get(j + 1).is_some_and(|d| d.is_ascii_digit() || *d == '$') {
                let run = pega_ref_run(&mut i);
                toks.push(Tok::Ref(ler_ref(&run, None).ok_or("referência inválida")?));
                continue;
            }
            let mut s = String::new();
            while i < ch.len() && ch[i].is_ascii_digit() {
                s.push(ch[i]);
                i += 1;
            }
            if ch.get(i) == Some(&dec) {
                s.push('.');
                i += 1;
                while i < ch.len() && ch[i].is_ascii_digit() {
                    s.push(ch[i]);
                    i += 1;
                }
            }
            if matches!(ch.get(i), Some('e') | Some('E'))
                && (ch.get(i + 1).is_some_and(|d| d.is_ascii_digit())
                    || (matches!(ch.get(i + 1), Some('+') | Some('-')) && ch.get(i + 2).is_some_and(|d| d.is_ascii_digit())))
            {
                s.push('e');
                i += 1;
                if matches!(ch[i], '+' | '-') {
                    s.push(ch[i]);
                    i += 1;
                }
                while i < ch.len() && ch[i].is_ascii_digit() {
                    s.push(ch[i]);
                    i += 1;
                }
            }
            let _ = ini;
            toks.push(Tok::Num(s.parse().map_err(|_| "número inválido")?));
            continue;
        }
        if eh_letra(c) {
            let ini = i;
            while i < ch.len() && eh_letra(ch[i]) {
                i += 1;
            }
            let palavra: String = ch[ini..i].iter().collect();
            if ch.get(i) == Some(&'!') {
                i += 1;
                let run = pega_ref_run(&mut i);
                toks.push(Tok::Ref(ler_ref(&run, Some(palavra)).ok_or("referência inválida")?));
                continue;
            }
            if ch.get(i) == Some(&'(') {
                let nome = palavra.to_uppercase();
                let nome = nome.strip_prefix("_XLFN.").unwrap_or(&nome).to_string();
                toks.push(Tok::Func(if lingua == Lingua::Pt { nome_xlsx(&nome) } else { nome }));
                continue;
            }
            match palavra.to_uppercase().as_str() {
                "TRUE" | "VERDADEIRO" => {
                    toks.push(Tok::Bool(true));
                    continue;
                }
                "FALSE" | "FALSO" => {
                    toks.push(Tok::Bool(false));
                    continue;
                }
                _ => {}
            }
            // referência (pode continuar com :B2 ou :C)
            let mut run = palavra;
            if ch.get(i) == Some(&':') {
                i += 1;
                run.push(':');
                run.push_str(&pega_ref_run(&mut i));
            }
            toks.push(Tok::Ref(ler_ref(&run, None).ok_or_else(|| format!("não entendi \"{run}\""))?));
            continue;
        }
        let dois: String = ch[i..(i + 2).min(ch.len())].iter().collect();
        let (t, n) = match (c, dois.as_str()) {
            (_, "<>") => (Tok::Op(Op::Dif), 2),
            (_, "<=") => (Tok::Op(Op::MenIg), 2),
            (_, ">=") => (Tok::Op(Op::MaiIg), 2),
            ('<', _) => (Tok::Op(Op::Men), 1),
            ('>', _) => (Tok::Op(Op::Mai), 1),
            ('=', _) => (Tok::Op(Op::Ig), 1),
            ('+', _) => (Tok::Op(Op::Soma), 1),
            ('-', _) => (Tok::Op(Op::Sub), 1),
            ('*', _) => (Tok::Op(Op::Mul), 1),
            ('/', _) => (Tok::Op(Op::Div), 1),
            ('^', _) => (Tok::Op(Op::Pot), 1),
            ('&', _) => (Tok::Op(Op::Conc), 1),
            ('%', _) => (Tok::Pct, 1),
            ('(', _) => (Tok::Abre, 1),
            (')', _) => (Tok::Fecha, 1),
            (x, _) if x == sep => (Tok::Sep, 1),
            (x, _) => return Err(format!("não entendi \"{x}\"")),
        };
        toks.push(t);
        i += n;
    }
    Ok(toks)
}

struct Leitor {
    toks: Vec<Tok>,
    i: usize,
}

impl Leitor {
    fn ver(&self) -> Option<&Tok> {
        self.toks.get(self.i)
    }
    fn prox(&mut self) -> Option<Tok> {
        let t = self.toks.get(self.i).cloned();
        self.i += 1;
        t
    }
    fn op(&self) -> Option<Op> {
        match self.ver() {
            Some(Tok::Op(o)) => Some(*o),
            _ => None,
        }
    }
    fn binario(&mut self, nivel: u8) -> Result<Expr, String> {
        if nivel > 5 {
            return self.unario();
        }
        let mut esq = self.binario(nivel + 1)?;
        while let Some(o) = self.op().filter(|o| o.prec() == nivel) {
            self.i += 1;
            let dir = self.binario(nivel + 1)?;
            esq = Expr::Bin(o, Box::new(esq), Box::new(dir));
        }
        Ok(esq)
    }
    fn unario(&mut self) -> Result<Expr, String> {
        match self.op() {
            Some(Op::Sub) => {
                self.i += 1;
                Ok(Expr::Neg(Box::new(self.unario()?)))
            }
            Some(Op::Soma) => {
                self.i += 1;
                self.unario()
            }
            _ => self.posfixo(),
        }
    }
    fn posfixo(&mut self) -> Result<Expr, String> {
        let mut e = self.primario()?;
        while self.ver() == Some(&Tok::Pct) {
            self.i += 1;
            e = Expr::Pct(Box::new(e));
        }
        Ok(e)
    }
    fn primario(&mut self) -> Result<Expr, String> {
        match self.prox() {
            Some(Tok::Num(n)) => Ok(Expr::Num(n)),
            Some(Tok::Texto(s)) => Ok(Expr::Texto(s)),
            Some(Tok::Bool(b)) => Ok(Expr::Bool(b)),
            Some(Tok::Erro(e)) => Ok(Expr::Erro(e)),
            Some(Tok::Ref(r)) => Ok(Expr::Ref(r)),
            Some(Tok::Abre) => {
                let e = self.binario(1)?;
                if self.prox() != Some(Tok::Fecha) {
                    return Err("faltou fechar parênteses".into());
                }
                Ok(e)
            }
            Some(Tok::Func(nome)) => {
                if self.prox() != Some(Tok::Abre) {
                    return Err("faltou abrir parênteses".into());
                }
                let mut args = vec![];
                if self.ver() == Some(&Tok::Fecha) {
                    self.i += 1;
                    return Ok(Expr::Func(nome, args));
                }
                loop {
                    // argumento vazio: SE(A1;;2)
                    if matches!(self.ver(), Some(Tok::Sep) | Some(Tok::Fecha)) {
                        args.push(Expr::Texto(String::new()));
                    } else {
                        args.push(self.binario(1)?);
                    }
                    match self.prox() {
                        Some(Tok::Sep) => continue,
                        Some(Tok::Fecha) => break,
                        _ => return Err("faltou fechar parênteses".into()),
                    }
                }
                Ok(Expr::Func(nome, args))
            }
            Some(_) => Err("fórmula incompleta ou com algo fora do lugar".into()),
            None => Err("fórmula incompleta".into()),
        }
    }
}

/// Lê uma fórmula (sem o "=" do começo).
pub fn ler(f: &str, lingua: Lingua) -> Result<Expr, String> {
    let mut l = Leitor { toks: tokenizar(f.trim(), lingua)?, i: 0 };
    let e = l.binario(1)?;
    if l.i < l.toks.len() {
        return Err("sobrou algo no fim da fórmula".into());
    }
    Ok(e)
}

// ---------- escrita ----------

fn numero(n: f64, lingua: Lingua) -> String {
    let s = if n.fract() == 0.0 && n.abs() < 1e15 { format!("{}", n as i64) } else { format!("{n}") };
    if lingua == Lingua::Pt { s.replace('.', ",") } else { s }
}

fn nome_aba(a: &str) -> String {
    if !a.is_empty() && a.chars().all(|c| c.is_alphanumeric() || c == '_') && !a.chars().next().unwrap().is_ascii_digit() && endereco::ler(a).is_none() {
        a.to_string()
    } else {
        format!("'{}'", a.replace('\'', "''"))
    }
}

pub fn ref_texto(r: &Ref) -> String {
    let canto = |k: &Canto| format!("{}{}{}{}", if k.abs_c { "$" } else { "" }, endereco::letras(k.c), if k.abs_l { "$" } else { "" }, k.l + 1);
    let d = |b: bool| if b { "$" } else { "" };
    let corpo = match &r.alvo {
        Alvo::Celula(a) => canto(a),
        Alvo::Area(a, b) => format!("{}:{}", canto(a), canto(b)),
        Alvo::Colunas(a, b, x, y) => format!("{}{}:{}{}", d(*x), endereco::letras(*a), d(*y), endereco::letras(*b)),
        Alvo::Linhas(a, b, x, y) => format!("{}{}:{}{}", d(*x), a + 1, d(*y), b + 1),
    };
    match &r.aba {
        Some(a) => format!("{}!{}", nome_aba(a), corpo),
        None => corpo,
    }
}

fn prec(e: &Expr) -> u8 {
    match e {
        Expr::Bin(o, ..) => o.prec(),
        Expr::Neg(_) => 6,
        Expr::Pct(_) => 7,
        _ => 8,
    }
}

pub fn escrever(e: &Expr, lingua: Lingua) -> String {
    let sep = if lingua == Lingua::Pt { ";" } else { "," };
    let filho = |f: &Expr, minimo: u8| {
        let s = escrever(f, lingua);
        if prec(f) < minimo { format!("({s})") } else { s }
    };
    match e {
        Expr::Num(n) => numero(*n, lingua),
        Expr::Texto(s) => format!("\"{}\"", s.replace('"', "\"\"")),
        Expr::Bool(b) => match (lingua, b) {
            (Lingua::Pt, true) => "VERDADEIRO".into(),
            (Lingua::Pt, false) => "FALSO".into(),
            (_, true) => "TRUE".into(),
            (_, false) => "FALSE".into(),
        },
        Expr::Erro(er) => (if lingua == Lingua::Pt { er.pt() } else { er.xlsx() }).into(),
        Expr::Ref(r) => ref_texto(r),
        Expr::Func(n, args) => {
            let nome = if lingua == Lingua::Pt { nome_pt(n) } else { n.clone() };
            format!("{nome}({})", args.iter().map(|a| escrever(a, lingua)).collect::<Vec<_>>().join(sep))
        }
        Expr::Neg(x) => format!("-{}", filho(x, 6)),
        Expr::Pct(x) => format!("{}%", filho(x, 7)),
        Expr::Bin(o, a, b) => format!("{}{}{}", filho(a, o.prec()), o.texto(), filho(b, o.prec() + 1)),
    }
}

/// Fórmula digitada em português para o padrão do .xlsx (sem "=").
pub fn para_xlsx(pt: &str) -> Result<String, String> {
    ler(pt, Lingua::Pt).map(|e| escrever(&e, Lingua::Xlsx))
}

/// Fórmula do .xlsx para mostrar em português (sem "="). Se não ler, devolve como veio.
pub fn para_pt(x: &str) -> String {
    ler(x, Lingua::Xlsx).map(|e| escrever(&e, Lingua::Pt)).unwrap_or_else(|_| x.to_string())
}

// ---------- ajuste de referências ----------

/// Troca cada referência por outra (ou por #REF! quando vira None).
pub fn mapear(e: &Expr, f: &mut dyn FnMut(&Ref) -> Option<Ref>) -> Expr {
    match e {
        Expr::Ref(r) => f(r).map(Expr::Ref).unwrap_or(Expr::Erro(Erro::Ref)),
        Expr::Func(n, a) => Expr::Func(n.clone(), a.iter().map(|x| mapear(x, f)).collect()),
        Expr::Neg(x) => Expr::Neg(Box::new(mapear(x, f))),
        Expr::Pct(x) => Expr::Pct(Box::new(mapear(x, f))),
        Expr::Bin(o, a, b) => Expr::Bin(*o, Box::new(mapear(a, f)), Box::new(mapear(b, f))),
        outro => outro.clone(),
    }
}

fn somar(v: u32, d: i64, max: u32) -> Option<u32> {
    let n = v as i64 + d;
    (n >= 0 && n < max as i64).then_some(n as u32)
}

/// Copiar e colar: as partes sem $ andam dl linhas e dc colunas.
pub fn deslocar(e: &Expr, dl: i64, dc: i64) -> Expr {
    let canto = |k: &Canto| -> Option<Canto> {
        Some(Canto {
            l: if k.abs_l { k.l } else { somar(k.l, dl, MAX_LINHAS)? },
            c: if k.abs_c { k.c } else { somar(k.c, dc, MAX_COLUNAS)? },
            ..*k
        })
    };
    mapear(e, &mut |r| {
        let alvo = match &r.alvo {
            Alvo::Celula(a) => Alvo::Celula(canto(a)?),
            Alvo::Area(a, b) => Alvo::Area(canto(a)?, canto(b)?),
            Alvo::Colunas(a, b, x, y) => Alvo::Colunas(
                if *x { *a } else { somar(*a, dc, MAX_COLUNAS)? },
                if *y { *b } else { somar(*b, dc, MAX_COLUNAS)? },
                *x,
                *y,
            ),
            Alvo::Linhas(a, b, x, y) => Alvo::Linhas(
                if *x { *a } else { somar(*a, dl, MAX_LINHAS)? },
                if *y { *b } else { somar(*b, dl, MAX_LINHAS)? },
                *x,
                *y,
            ),
        };
        Some(Ref { aba: r.aba.clone(), alvo })
    })
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Eixo {
    Linha,
    Coluna,
}

/// Linhas ou colunas inseridas (qtd > 0) ou apagadas (qtd < 0) em `em` na aba `alvo`.
/// `aba_formula` é a aba onde a fórmula mora (para referências sem aba).
pub fn ajustar(e: &Expr, aba_formula: &str, alvo: &str, eixo: Eixo, em: u32, qtd: i64) -> Expr {
    // posição única: some se foi apagada
    let pos = |v: u32| -> Option<u32> {
        if v < em {
            Some(v)
        } else if qtd < 0 && (v as i64) < em as i64 - qtd {
            None
        } else {
            Some((v as i64 + qtd) as u32)
        }
    };
    // ponta de intervalo: encolhe em vez de sumir
    let inicio = |v: u32| -> u32 { if v < em { v } else if qtd < 0 && (v as i64) < em as i64 - qtd { em } else { (v as i64 + qtd) as u32 } };
    let fim = |v: u32| -> Option<u32> {
        if v < em {
            Some(v)
        } else if qtd < 0 && (v as i64) < em as i64 - qtd {
            em.checked_sub(1)
        } else {
            Some((v as i64 + qtd) as u32)
        }
    };
    mapear(e, &mut |r| {
        let aba = r.aba.as_deref().unwrap_or(aba_formula);
        if aba != alvo {
            return Some(r.clone());
        }
        let mexe = |k: &Canto, ponta: u8| -> Option<Canto> {
            let v = if eixo == Eixo::Linha { k.l } else { k.c };
            let n = match ponta {
                0 => pos(v)?,
                1 => inicio(v),
                _ => fim(v)?,
            };
            Some(if eixo == Eixo::Linha { Canto { l: n, ..*k } } else { Canto { c: n, ..*k } })
        };
        let alvo = match &r.alvo {
            Alvo::Celula(a) => Alvo::Celula(mexe(a, 0)?),
            Alvo::Area(a, b) => {
                let (x, y) = if (eixo == Eixo::Linha && a.l <= b.l) || (eixo == Eixo::Coluna && a.c <= b.c) { (a, b) } else { (b, a) };
                let (nx, ny) = (mexe(x, 1)?, mexe(y, 2)?);
                let vazio = if eixo == Eixo::Linha { ny.l < nx.l } else { ny.c < nx.c };
                if vazio {
                    return None;
                }
                Alvo::Area(nx, ny)
            }
            Alvo::Colunas(a, b, x, y) if eixo == Eixo::Coluna => {
                let (na, nb) = (inicio(*a.min(b)), fim(*a.max(b))?);
                if nb < na {
                    return None;
                }
                Alvo::Colunas(na, nb, *x, *y)
            }
            Alvo::Linhas(a, b, x, y) if eixo == Eixo::Linha => {
                let (na, nb) = (inicio(*a.min(b)), fim(*a.max(b))?);
                if nb < na {
                    return None;
                }
                Alvo::Linhas(na, nb, *x, *y)
            }
            outro => outro.clone(),
        };
        Some(Ref { aba: r.aba.clone(), alvo })
    })
}

/// A aba mudou de nome: as referências a ela acompanham.
pub fn renomear_aba(e: &Expr, antigo: &str, novo: &str) -> Expr {
    mapear(e, &mut |r| {
        Some(Ref { aba: r.aba.as_ref().map(|a| if a.eq_ignore_ascii_case(antigo) { novo.to_string() } else { a.clone() }), alvo: r.alvo.clone() })
    })
}

/// A aba foi apagada: referências a ela viram #REF!.
pub fn sem_aba(e: &Expr, apagada: &str) -> Expr {
    mapear(e, &mut |r| if r.aba.as_deref().is_some_and(|a| a.eq_ignore_ascii_case(apagada)) { None } else { Some(r.clone()) })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ida_e_volta(pt: &str, xlsx: &str) {
        assert_eq!(para_xlsx(pt).unwrap(), xlsx, "pt -> xlsx de {pt}");
        assert_eq!(para_pt(xlsx), pt, "xlsx -> pt de {xlsx}");
    }

    #[test]
    fn traduz_portugues_e_xlsx() {
        ida_e_volta("SOMA(A1:A10)", "SUM(A1:A10)");
        ida_e_volta("SE(B2>10;\"alto\";\"baixo\")", "IF(B2>10,\"alto\",\"baixo\")");
        ida_e_volta("PROCV(D2;$A$1:$C$20;3;FALSO)", "VLOOKUP(D2,$A$1:$C$20,3,FALSE)");
        ida_e_volta("MÉDIA(Vendas!B:B)*1,5", "AVERAGE(Vendas!B:B)*1.5");
        ida_e_volta("SOMA('Minha aba'!A1:B2;2:3)", "SUM('Minha aba'!A1:B2,2:3)");
        ida_e_volta("CONT.SE(A:A;\">=10\")&\" itens\"", "COUNTIF(A:A,\">=10\")&\" itens\"");
        assert_eq!(para_xlsx("media(a1;b2)").unwrap(), "AVERAGE(A1,B2)", "sem acento e minúsculo também vale");
        assert_eq!(para_pt("_xlfn.XLOOKUP(A1,B:B,C:C)"), "PROCX(A1;B:B;C:C)");
    }

    #[test]
    fn precedencia_como_no_excel() {
        assert_eq!(escrever(&ler("1+2*3", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "1+2*3");
        assert_eq!(escrever(&ler("(1+2)*3", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "(1+2)*3");
        assert_eq!(escrever(&ler("-2^2", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "-2^2");
        assert_eq!(ler("-2^2", Lingua::Xlsx).unwrap(), Expr::Bin(Op::Pot, Box::new(Expr::Neg(Box::new(Expr::Num(2.0)))), Box::new(Expr::Num(2.0))));
        assert_eq!(escrever(&ler("A1&\"x\"=B1", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "A1&\"x\"=B1");
        assert_eq!(escrever(&ler("10%*2", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "10%*2");
        assert_eq!(escrever(&ler("1-(2-3)", Lingua::Xlsx).unwrap(), Lingua::Xlsx), "1-(2-3)");
    }

    #[test]
    fn erros_de_digitacao_explicam() {
        assert!(para_xlsx("SOMA(A1").unwrap_err().contains("parênteses"));
        assert!(para_xlsx("\"aberto").unwrap_err().contains("aspas"));
        assert!(para_xlsx("1+").is_err());
        assert!(para_xlsx("A1 B2").is_err());
    }

    #[test]
    fn copiar_e_colar_desloca_so_o_que_nao_tem_cifrao() {
        let e = ler("A1+$B$2+C$3+$D4+SUM(E5:F6)", Lingua::Xlsx).unwrap();
        assert_eq!(escrever(&deslocar(&e, 2, 1), Lingua::Xlsx), "B3+$B$2+D$3+$D6+SUM(F7:G8)");
        assert_eq!(escrever(&deslocar(&ler("A1", Lingua::Xlsx).unwrap(), -1, 0), Lingua::Xlsx), "#REF!");
    }

    #[test]
    fn inserir_e_apagar_linhas_ajusta_referencias() {
        let e = ler("A1+A5+SUM(A2:A10)+Outra!A5", Lingua::Xlsx).unwrap();
        // 2 linhas inseridas antes da linha 3 (índice 2) na aba "Plan1"
        assert_eq!(escrever(&ajustar(&e, "Plan1", "Plan1", Eixo::Linha, 2, 2), Lingua::Xlsx), "A1+A7+SUM(A2:A12)+Outra!A5");
        // apagar as linhas 4 a 6 (índices 3..5)
        assert_eq!(escrever(&ajustar(&e, "Plan1", "Plan1", Eixo::Linha, 3, -3), Lingua::Xlsx), "A1+#REF!+SUM(A2:A7)+Outra!A5");
        // apagar a coluna A some com tudo dela
        assert_eq!(escrever(&ajustar(&ler("SUM(A1:B2)+A1", Lingua::Xlsx).unwrap(), "P", "P", Eixo::Coluna, 0, -1), Lingua::Xlsx), "SUM(A1:A2)+#REF!");
    }

    #[test]
    fn renomear_e_apagar_aba() {
        let e = ler("Vendas!A1+'Custos 2026'!B2", Lingua::Xlsx).unwrap();
        assert_eq!(escrever(&renomear_aba(&e, "vendas", "Receitas"), Lingua::Xlsx), "Receitas!A1+'Custos 2026'!B2");
        assert_eq!(escrever(&sem_aba(&e, "Custos 2026"), Lingua::Xlsx), "Vendas!A1+#REF!");
    }
}