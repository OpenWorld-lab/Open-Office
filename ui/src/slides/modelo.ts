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
export type Texto = Base & { tipo: "texto"; papel: Papel; texto: string; estilo: EstiloTexto; fundo: string | null };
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