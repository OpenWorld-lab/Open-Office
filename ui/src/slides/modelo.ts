/** Apresentação do Open Slides (specs/015). Coordenadas em 960 × 540. */
export const LARGURA = 960;
export const ALTURA = 540;

export type Fonte = "Roboto" | "Roboto Serif" | "Roboto Mono";
export type TipoForma = "retangulo" | "arredondado" | "elipse" | "seta" | "linha";
export type Animacao = "nenhuma" | "aparecer" | "esmaecer" | "subir" | "zoom";
export type Transicao = "nenhuma" | "esmaecer" | "empurrar" | "cobrir" | "zoom";
export type Papel = "titulo" | "subtitulo" | "corpo" | "livre";

export type EstiloTexto = {
  fonte: Fonte | null; // null = a fonte do tema
  tamanho: number; // pt
  cor: string | null; // null = a cor do tema
  negrito: boolean;
  italico: boolean;
  sublinhado: boolean;
  alinhar: "esquerda" | "centro" | "direita";
  vertical: "topo" | "meio" | "base";
  marcadores: boolean;
};

type Base = { id: string; x: number; y: number; w: number; h: number; animacao: Animacao; /** graus, no sentido do relógio */ giro?: number };
/** Formatação de um pedaço do texto, por cima do estilo da caixa. */
export type Marca = { negrito?: boolean; italico?: boolean; sublinhado?: boolean; cor?: string };
/** Trecho do texto (posições de letra, `ate` fora) com formatação própria. */
export type Trecho = Marca & { de: number; ate: number };
export type Texto = Base & { tipo: "texto"; papel: Papel; texto: string; estilo: EstiloTexto; fundo: string | null; trechos?: Trecho[] };
export type Imagem = Base & { tipo: "imagem"; src: string };
export type Forma = Base & { tipo: "forma"; forma: TipoForma; preenchimento: string | null; borda: string | null; espessura: number };
export type Tabela = Base & { tipo: "tabela"; celulas: string[][]; cabecalho: boolean; tamanho: number };
export type Elemento = Texto | Imagem | Forma | Tabela;

export function novaTabela(linhas: number, colunas: number, x: number, y: number, w: number): Tabela {
  return { id: novoId(), tipo: "tabela", x, y, w, h: linhas * 40, celulas: Array.from({ length: linhas }, () => Array(colunas).fill("")), cabecalho: true, tamanho: 16, animacao: "nenhuma" };
}

/** Linha ou coluna nova (qtd 1) ou apagada (qtd -1) na posição `em`. */
export function mudarTabela(t: Tabela, coluna: boolean, em: number, qtd: 1 | -1): Tabela {
  const cel = t.celulas.map((l) => [...l]);
  if (coluna) {
    if (qtd < 0 && cel[0].length <= 1) return t;
    for (const l of cel) qtd > 0 ? l.splice(em, 0, "") : l.splice(em, 1);
    return { ...t, celulas: cel };
  }
  if (qtd < 0 && cel.length <= 1) return t;
  qtd > 0 ? cel.splice(em, 0, Array(cel[0].length).fill("")) : cel.splice(em, 1);
  return { ...t, celulas: cel, h: Math.max(20, t.h + (qtd * t.h) / t.celulas.length) };
}

export type Layout = "titulo" | "conteudo" | "duas" | "so-titulo" | "imagem" | "branco";
export type Slide = { id: string; layout: Layout; fundo: string | null; elementos: Elemento[]; notas: string; transicao: Transicao };
export type Apresentacao = { versao: 1; tema: string; slides: Slide[] };

export type Tema = { id: string; nome: string; fundo: string; texto: string; destaque: string; titulo: Fonte; corpo: Fonte };
export const TEMAS: Tema[] = [
  { id: "claro", nome: "Claro", fundo: "#ffffff", texto: "#1f2328", destaque: "#2b6cdf", titulo: "Roboto", corpo: "Roboto" },
  { id: "papel", nome: "Papel", fundo: "#f6f1e7", texto: "#2e2a24", destaque: "#b5532f", titulo: "Roboto Serif", corpo: "Roboto" },
  { id: "noite", nome: "Noite", fundo: "#14181f", texto: "#eef1f5", destaque: "#5ad1a4", titulo: "Roboto", corpo: "Roboto" },
  { id: "oceano", nome: "Oceano", fundo: "#0f3557", texto: "#f2f7fb", destaque: "#ffc857", titulo: "Roboto", corpo: "Roboto" },
  { id: "floresta", nome: "Floresta", fundo: "#eef3ea", texto: "#1d3021", destaque: "#2f7d4a", titulo: "Roboto Serif", corpo: "Roboto Serif" },
  { id: "codigo", nome: "Código", fundo: "#1e1b2e", texto: "#e8e6f0", destaque: "#ff7ab6", titulo: "Roboto Mono", corpo: "Roboto Mono" },
];
export const tema = (id: string) => TEMAS.find((t) => t.id === id) ?? TEMAS[0];

export const LAYOUTS: [Layout, string][] = [
  ["titulo", "Título"], ["conteudo", "Título e conteúdo"], ["duas", "Duas colunas"],
  ["so-titulo", "Só título"], ["imagem", "Título e imagem"], ["branco", "Em branco"],
];

let contador = 0;
export const novoId = (p = "e") => `${p}${Date.now().toString(36)}${(contador++).toString(36)}`;

export function estiloPadrao(papel: Papel): EstiloTexto {
  const base: EstiloTexto = { fonte: null, tamanho: 20, cor: null, negrito: false, italico: false, sublinhado: false, alinhar: "esquerda", vertical: "topo", marcadores: false };
  if (papel === "titulo") return { ...base, tamanho: 36, negrito: true, vertical: "meio" };
  if (papel === "subtitulo") return { ...base, tamanho: 22, alinhar: "centro" };
  if (papel === "corpo") return { ...base, marcadores: true };
  return base;
}

export function caixaTexto(papel: Papel, x: number, y: number, w: number, h: number, texto = "", mudar: Partial<EstiloTexto> = {}): Texto {
  return { id: novoId(), tipo: "texto", papel, x, y, w, h, texto, estilo: { ...estiloPadrao(papel), ...mudar }, fundo: null, animacao: "nenhuma" };
}

/** Caixas de cada layout: [papel, x, y, w, h, mudanças de estilo]. */
const CAIXAS: Record<Layout, [Papel, number, number, number, number, Partial<EstiloTexto>][]> = {
  titulo: [["titulo", 80, 170, 800, 120, { tamanho: 44, alinhar: "centro" }], ["subtitulo", 80, 300, 800, 70, {}]],
  conteudo: [["titulo", 60, 30, 840, 90, {}], ["corpo", 60, 135, 840, 370, {}]],
  duas: [["titulo", 60, 30, 840, 90, {}], ["corpo", 60, 135, 410, 370, {}], ["corpo", 490, 135, 410, 370, {}]],
  "so-titulo": [["titulo", 60, 30, 840, 90, {}]],
  imagem: [["titulo", 60, 30, 840, 90, {}]],
  branco: [],
};

/** Slide novo no layout, com as dicas de onde escrever (vazias: a tela mostra a dica). */
export function novoSlide(layout: Layout): Slide {
  return { id: novoId("s"), layout, fundo: null, notas: "", transicao: "nenhuma", elementos: CAIXAS[layout].map(([p, x, y, w, h, m]) => caixaTexto(p, x, y, w, h, "", m)) };
}

/** Troca o layout: as caixas do layout novo recebem o texto das antigas, na ordem do papel. */
export function trocarLayout(s: Slide, layout: Layout): Slide {
  const caixas = s.elementos.filter((e): e is Texto => e.tipo === "texto" && e.papel !== "livre");
  const outros = s.elementos.filter((e) => !(e.tipo === "texto" && e.papel !== "livre"));
  const usados = new Set<string>();
  const novos = CAIXAS[layout].map(([p, x, y, w, h, m]) => {
    const antiga = caixas.find((c) => !usados.has(c.id) && (c.papel === p || (p === "corpo" && c.papel === "subtitulo") || (p === "subtitulo" && c.papel === "corpo")));
    if (antiga) usados.add(antiga.id);
    const nova = caixaTexto(p, x, y, w, h, antiga?.texto ?? "", m);
    return antiga ? { ...nova, id: antiga.id, animacao: antiga.animacao, estilo: { ...nova.estilo, cor: antiga.estilo.cor, fonte: antiga.estilo.fonte } } : nova;
  });
  // texto que não coube no layout novo vira caixa livre, para nada se perder
  const sobras = caixas.filter((c) => !usados.has(c.id) && c.texto.trim()).map((c) => ({ ...c, papel: "livre" as Papel }));
  return { ...s, layout, elementos: [...novos, ...sobras, ...outros] };
}

export function novaApresentacao(temaId = "claro"): Apresentacao {
  return { versao: 1, tema: temaId, slides: [novoSlide("titulo")] };
}

export function duplicarSlide(s: Slide): Slide {
  return { ...structuredClone(s), id: novoId("s"), elementos: s.elementos.map((e) => ({ ...structuredClone(e), id: novoId() })) };
}

export function moverItem<T>(lista: T[], de: number, para: number): T[] {
  const v = [...lista];
  const [x] = v.splice(de, 1);
  v.splice(Math.max(0, Math.min(v.length, para)), 0, x);
  return v;
}

/** Título da apresentação: o primeiro título com texto. */
export function tituloDe(a: Apresentacao): string {
  for (const s of a.slides) for (const e of s.elementos) if (e.tipo === "texto" && e.papel === "titulo" && e.texto.trim()) return e.texto.trim().split("\n")[0].slice(0, 80);
  for (const s of a.slides) for (const e of s.elementos) if (e.tipo === "texto" && e.texto.trim()) return e.texto.trim().split("\n")[0].slice(0, 80);
  return "";
}

/** Cor e fonte que valem para o texto (do próprio elemento ou do tema). */
export function corTexto(e: Texto, t: Tema): string {
  return e.estilo.cor ?? (e.papel === "titulo" ? t.texto : t.texto);
}
export function fonteTexto(e: Texto, t: Tema): Fonte {
  return e.estilo.fonte ?? (e.papel === "titulo" ? t.titulo : t.corpo);
}

/** Ordem dos cliques da animação no slide. */
export function passosDe(s: Slide): Elemento[] {
  return s.elementos.filter((e) => e.animacao !== "nenhuma");
}

/** Limita um elemento para não sumir da folha. */
export function dentro(e: Elemento): Elemento {
  const w = Math.max(10, Math.min(e.w, LARGURA * 2)), h = Math.max(e.tipo === "forma" && e.forma === "linha" ? 0 : 10, Math.min(e.h, ALTURA * 2));
  return { ...e, w, h, x: Math.max(-w + 20, Math.min(LARGURA - 20, e.x)), y: Math.max(-h + 20, Math.min(ALTURA - 20, e.y)) };
}

export function linhasDe(texto: string): string[] {
  return texto.split("\n");
}

// ---------- formatação por trecho ----------

const CHAVES_MARCA = ["negrito", "italico", "sublinhado", "cor"] as const;
const soMarca = (t: Marca): Marca => { const m: Marca = {}; for (const k of CHAVES_MARCA) if (t[k] !== undefined) (m as any)[k] = t[k]; return m; };
const mesma = (a: Marca, b: Marca) => CHAVES_MARCA.every((k) => a[k] === b[k]);

/** Marca de cada letra. */
export function porLetra(n: number, trechos: Trecho[] = []): Marca[] {
  const a: Marca[] = Array.from({ length: n }, () => ({}));
  for (const t of trechos) for (let i = Math.max(0, t.de); i < Math.min(n, t.ate); i++) a[i] = { ...a[i], ...soMarca(t) };
  return a;
}

/** Junta letras vizinhas com a mesma marca em trechos (as letras sem marca ficam de fora). */
export function juntar(a: Marca[]): Trecho[] {
  const out: Trecho[] = [];
  for (let i = 0; i < a.length; i++) {
    const m = soMarca(a[i]);
    if (!Object.keys(m).length) continue;
    const ult = out[out.length - 1];
    if (ult && ult.ate === i && mesma(ult, m)) ult.ate = i + 1;
    else out.push({ ...m, de: i, ate: i + 1 });
  }
  return out;
}

/** Aplica uma marca às letras de `de` até `ate`. */
export function marcar(texto: string, trechos: Trecho[] | undefined, de: number, ate: number, m: Marca): Trecho[] {
  const a = porLetra(texto.length, trechos);
  for (let i = Math.max(0, de); i < Math.min(texto.length, ate); i++) a[i] = { ...a[i], ...m };
  return juntar(a);
}

/** Tira uma propriedade de todos os trechos (quando ela passa a valer para a caixa inteira). */
export function tirarMarca(trechos: Trecho[] | undefined, chave: keyof Marca): Trecho[] {
  return juntar(porLetra(Math.max(0, ...(trechos ?? []).map((t) => t.ate)), (trechos ?? []).map((t) => { const c = { ...t }; delete c[chave]; return c; })));
}

/** Todas as letras do pedaço têm a propriedade ligada (contando o estilo da caixa)? */
export function tudoCom(e: Texto, de: number, ate: number, chave: "negrito" | "italico" | "sublinhado"): boolean {
  const a = porLetra(e.texto.length, e.trechos);
  for (let i = de; i < ate; i++) if (e.texto[i] !== "\n" && !(a[i][chave] ?? e.estilo[chave])) return false;
  return true;
}

/** O texto em linhas, cada linha em pedaços com a mesma marca. */
export function pedacos(texto: string, trechos?: Trecho[]): { t: string; m: Marca }[][] {
  const a = porLetra(texto.length, trechos);
  const linhas: { t: string; m: Marca }[][] = [[]];
  for (let i = 0; i < texto.length; i++) {
    if (texto[i] === "\n") { linhas.push([]); continue; }
    const l = linhas[linhas.length - 1];
    const ult = l[l.length - 1];
    if (ult && mesma(ult.m, a[i])) ult.t += texto[i];
    else l.push({ t: texto[i], m: soMarca(a[i]) });
  }
  return linhas;
}
