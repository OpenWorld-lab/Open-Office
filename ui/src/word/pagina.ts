/** Medidas da folha A4 em px (96 por polegada). */
export const MM = 96 / 25.4;
export const A4 = { largura: 210 * MM, altura: 297 * MM, margem: 25 * MM, vao: 24 };
export const ALTURA_UTIL = A4.altura - 2 * A4.margem;
export const LARGURA_UTIL = A4.largura - 2 * A4.margem;
export const PASSO = A4.altura + A4.vao;

/** `comProximo`: título, que não fica sozinho no pé da folha. */
export type Bloco = { altura: number; quebraDepois?: boolean; comProximo?: boolean };
/** Do bloco seguinte, quanto precisa caber junto com o título (umas 3 linhas). */
const JUNTO = 66;

const topoDaPagina = (p: number) => p * PASSO + A4.margem;
const fundoDaPagina = (p: number) => p * PASSO + A4.altura - A4.margem;

/**
 * Onde cada bloco cai nas folhas: devolve o espaço a empurrar antes de cada um
 * (para não cortar o bloco no fim da folha) e quantas folhas o documento tem.
 * Bloco mais alto que uma folha atravessa a quebra.
 */
export function paginar(blocos: Bloco[]): { espacos: number[]; paginas: number } {
  const espacos: number[] = [];
  let y = topoDaPagina(0);
  let p = 0;
  let forcar = false;
  for (const [i, b] of blocos.entries()) {
    let esp = 0;
    const irPara = (pagina: number) => { const alvo = topoDaPagina(pagina); if (alvo > y) { esp += alvo - y; y = alvo; } p = pagina; };
    if (forcar) { irPara(p + 1); forcar = false; }
    // caiu fora da área de texto (depois de um bloco alto): segue para a área de texto certa
    while (y > fundoDaPagina(p) + 0.5) irPara(p + 1);
    // não cabe no resto da folha: começa na próxima (se couber numa folha inteira)
    const junto = b.comProximo && blocos[i + 1] ? Math.min(blocos[i + 1].altura, JUNTO) : 0;
    if (y + b.altura + junto > fundoDaPagina(p) + 0.5 && b.altura + junto <= ALTURA_UTIL && y > topoDaPagina(p) + 0.5) irPara(p + 1);
    espacos.push(Math.round(esp));
    y += b.altura;
    if (b.quebraDepois) forcar = true;
  }
  return { espacos, paginas: Math.max(p, Math.floor((y - 1) / PASSO)) + 1 };
}