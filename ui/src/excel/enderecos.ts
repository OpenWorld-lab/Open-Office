/** Medidas e endereços da grade. */
export const LARGURA = 100;
export const ALTURA = 24;
export const MAX_LINHAS = 100_000;
export const MAX_COLUNAS = 702;

export function letras(c: number): string {
  let s = "";
  c += 1;
  while (c > 0) {
    const r = (c - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    c = Math.floor((c - 1) / 26);
  }
  return s;
}
export const nome = (l: number, c: number) => `${letras(c)}${l + 1}`;

/** Lê "B3" ou "b3" em [linha, coluna]. */
export function lerNome(s: string): [number, number] | null {
  const m = /^\s*\$?([a-z]{1,2})\$?(\d+)\s*$/i.exec(s);
  if (!m) return null;
  let c = 0;
  for (const ch of m[1].toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64);
  const l = Number(m[2]);
  return l >= 1 && l <= MAX_LINHAS && c <= MAX_COLUNAS ? [l - 1, c - 1] : null;
}

export function intervaloTexto([l1, c1, l2, c2]: [number, number, number, number]): string {
  return l1 === l2 && c1 === c2 ? nome(l1, c1) : `${nome(l1, c1)}:${nome(l2, c2)}`;
}

/** Posições das colunas com larguras que variam. */
export class Colunas {
  private larguras: Map<number, number>;
  constructor(larguras: Iterable<[number, number]> = []) {
    this.larguras = new Map(larguras);
  }
  largura(c: number): number {
    return this.larguras.get(c) ?? LARGURA;
  }
  /** x do começo da coluna c. */
  x(c: number): number {
    let x = c * LARGURA;
    for (const [k, w] of this.larguras) if (k < c) x += w - LARGURA;
    return x;
  }
  /** Coluna que está em x. */
  em(x: number): number {
    let c = Math.max(0, Math.floor(x / LARGURA));
    // ajusta pelas larguras diferentes (poucas, então dá para andar)
    while (c > 0 && this.x(c) > x) c--;
    while (c < MAX_COLUNAS - 1 && this.x(c + 1) <= x) c++;
    return c;
  }
}

/** Ordena a seleção: [linha1, coluna1, linha2, coluna2]. */
export function area(a: [number, number], b: [number, number]): [number, number, number, number] {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

/** Ao digitar uma fórmula, clicar numa célula põe a referência se o cursor está depois de um operador. */
export function aceitaReferencia(texto: string, cursor: number): boolean {
  if (!texto.startsWith("=")) return false;
  const antes = texto.slice(0, cursor).trimEnd();
  return /[=+\-*/^&;(<>:]$/.test(antes);
}

/** Posição vertical das linhas: alturas diferentes e linhas escondidas pelo filtro (altura 0). */
export class Linhas {
  private alt: Map<number, number>;
  private exc: number[];
  private acum: number[];
  constructor(ocultas: number[] = [], alturas: Iterable<[number, number]> = []) {
    this.alt = new Map(alturas);
    for (const l of ocultas) this.alt.set(l, 0);
    this.exc = [...this.alt.keys()].sort((a, b) => a - b);
    this.acum = [0];
    for (const l of this.exc) this.acum.push(this.acum[this.acum.length - 1] + this.alt.get(l)! - ALTURA);
  }
  oculta(l: number): boolean {
    return this.alt.get(l) === 0;
  }
  altura(l: number): number {
    return this.alt.get(l) ?? ALTURA;
  }
  /** Quantas linhas diferentes da padrão vêm antes de l. */
  private antes(l: number): number {
    let a = 0, b = this.exc.length;
    while (a < b) { const m = (a + b) >> 1; if (this.exc[m] < l) a = m + 1; else b = m; }
    return a;
  }
  /** y do começo da linha l. */
  y(l: number): number {
    return l * ALTURA + this.acum[this.antes(l)];
  }
  /** Linha (à vista) que está em y. */
  em(y: number): number {
    let a = 0, b = MAX_LINHAS - 1;
    while (a < b) { const m = (a + b + 1) >> 1; if (this.y(m) <= y) a = m; else b = m - 1; }
    return a;
  }
  /** A linha à vista mais perto de l, andando no sentido de passo (+1 ou −1). */
  visivel(l: number, passo: 1 | -1): number {
    let x = l;
    while (this.oculta(x) && x + passo >= 0 && x + passo < MAX_LINHAS) x += passo;
    if (this.oculta(x)) { x = l; while (this.oculta(x) && x - passo >= 0) x -= passo; }
    return x;
  }
}