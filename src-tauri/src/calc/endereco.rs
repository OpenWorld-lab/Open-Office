//! Endereços de célula: colunas em letras (A..ZZ), linhas a partir de 1.
pub const MAX_LINHAS: u32 = 100_000;
pub const MAX_COLUNAS: u32 = 702; // A..ZZ

/// Coluna (0 = A) em letras.
pub fn letras(mut c: u32) -> String {
    let mut s = Vec::new();
    loop {
        s.push((b'A' + (c % 26) as u8) as char);
        if c < 26 {
            break;
        }
        c = c / 26 - 1;
    }
    s.iter().rev().collect()
}

/// Letras em coluna (A = 0). Só A..ZZ.
pub fn coluna(l: &str) -> Option<u32> {
    if l.is_empty() || l.len() > 3 || !l.bytes().all(|b| b.is_ascii_alphabetic()) {
        return None;
    }
    let mut c: u32 = 0;
    for b in l.to_ascii_uppercase().bytes() {
        c = c * 26 + (b - b'A' + 1) as u32;
    }
    (c >= 1 && c <= MAX_COLUNAS).then_some(c - 1)
}

/// "B3" para (linha 2, coluna 1).
pub fn nome(l: u32, c: u32) -> String {
    format!("{}{}", letras(c), l + 1)
}

/// Lê "A1", "$A$1": (linha, coluna, linha fixa, coluna fixa).
pub fn ler(s: &str) -> Option<(u32, u32, bool, bool)> {
    let b = s.as_bytes();
    let mut i = 0;
    let abs_c = b.first() == Some(&b'$');
    if abs_c {
        i += 1;
    }
    let ini = i;
    while i < b.len() && b[i].is_ascii_alphabetic() {
        i += 1;
    }
    let c = coluna(&s[ini..i])?;
    let abs_l = b.get(i) == Some(&b'$');
    if abs_l {
        i += 1;
    }
    let num = &s[i..];
    if num.is_empty() || !num.bytes().all(|x| x.is_ascii_digit()) || num.starts_with('0') {
        return None;
    }
    let l: u32 = num.parse().ok()?;
    (l >= 1 && l <= MAX_LINHAS).then_some((l - 1, c, abs_l, abs_c))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn letras_e_colunas_vao_e_voltam() {
        for (c, s) in [(0, "A"), (25, "Z"), (26, "AA"), (51, "AZ"), (52, "BA"), (701, "ZZ")] {
            assert_eq!(letras(c), s);
            assert_eq!(coluna(s), Some(c));
        }
        assert_eq!(coluna("AAA"), None);
        assert_eq!(ler("$B$12"), Some((11, 1, true, true)));
        assert_eq!(ler("b3"), Some((2, 1, false, false)));
        assert_eq!(ler("A0"), None);
        assert_eq!(ler("A100001"), None);
        assert_eq!(nome(9, 27), "AB10");
    }
}