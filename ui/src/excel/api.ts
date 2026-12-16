import { chamar } from "../api";

export type Formato = "geral" | "numero" | "moeda" | "porcentagem" | "data" | "texto";
export type Estilo = {
  negrito: boolean; italico: boolean; sublinhado: boolean; cor: string | null; fundo: string | null;
  alinhar: "esquerda" | "centro" | "direita" | null; quebrar: boolean; borda: boolean; formato: Formato; casas: number | null;
};
export type Mudanca = Partial<{
  negrito: boolean; italico: boolean; sublinhado: boolean; cor: string | null; fundo: string | null;
  alinhar: string | null; quebrar: boolean; borda: boolean; formato: Formato; casas: number | null; mais_casas: number;
}>;
export type Info = { abas: string[]; estilos: Estilo[]; caminho: string | null; rascunho: string | null; avisos: string[] };
export type Visivel = { l: number; c: number; texto: string; estilo: number; tipo: "num" | "erro" | "bool" | "texto"; fundo?: string; cor?: string };
export type Filtro = { area: Area; colunas: Record<string, string[]> };
export type Janela = { celulas: Visivel[]; larguras: [number, number][]; linhas: number; colunas: number; congelar: [number, number]; filtro: Filtro | null; ocultas: number[]; alturas: [number, number][]; mescladas: Area[] };
export type TipoRegra = "maior" | "menor" | "entre" | "igual" | "contem" | "duplicado";
export type Regra = { area: [number, number, number, number]; tipo: TipoRegra; a: string; b: string; fundo: string | null; cor: string | null };
export type Area = [number, number, number, number];
export type Grafico = { id: number; tipo: "colunas" | "barras" | "linhas" | "pizza"; titulo: string; intervalo: string; x: number; y: number; largura: number; altura: number };
export type GraficoTela = { grafico: Grafico; rotulos: string[]; series: [string, number[]][] };
export type Recente = { caminho: string; titulo: string; aberto_em: number };
export type Rascunho = { id: string; titulo: string; alterado_em: number };

export const excelApi = {
  novo: () => chamar<Info>("excel_novo", {}, { abas: ["Planilha1"], estilos: [], caminho: null, rascunho: "p", avisos: [] }),
  abrir: (caminho: string) => chamar<Info>("excel_abrir", { caminho }, null as any),
  abrirRascunho: (id: string) => chamar<Info>("excel_abrir_rascunho", { id }, null as any),
  rascunhos: () => chamar<Rascunho[]>("excel_rascunhos", {}, []),
  apagarRascunho: (id: string) => chamar<void>("excel_apagar_rascunho", { id }, undefined),
  recentes: () => chamar<Recente[]>("excel_recentes", {}, []),
  salvar: (aba: number) => chamar<string | null>("excel_salvar", { aba }, null),
  salvarComo: (caminho: string, aba: number) => chamar<Info>("excel_salvar_como", { caminho, aba }, null as any),
  info: () => chamar<Info>("excel_info", {}, null as any),
  janela: (aba: number, area: Area) => chamar<Janela>("excel_janela", { aba, area }, { celulas: [], larguras: [], linhas: 0, colunas: 0, congelar: [0, 0], filtro: null, ocultas: [], alturas: [], mescladas: [] }),
  classificar: (aba: number, area: Area, coluna: number, crescente: boolean) => chamar<[Area, boolean]>("excel_classificar", { aba, area, coluna, crescente }, [area, false]),
  regras: (aba: number) => chamar<Regra[]>("excel_regras", { aba }, []),
  definirRegras: (aba: number, regras: Regra[]) => chamar<void>("excel_regras_definir", { aba, regras }, undefined),
  filtrar: (aba: number, area: Area | null) => chamar<Area | null>("excel_filtrar", { aba, area }, null),
  valoresFiltro: (aba: number, c: number) => chamar<string[]>("excel_valores_filtro", { aba, c }, []),
  filtrarColuna: (aba: number, c: number, valores: string[] | null) => chamar<void>("excel_filtrar_coluna", { aba, c, valores }, undefined),
  altura: (aba: number, l: number, px: number) => chamar<void>("excel_altura", { aba, l, px }, undefined),
  mesclar: (aba: number, area: Area) => chamar<[boolean, boolean]>("excel_mesclar", { aba, area }, [false, false]),
  congelar: (aba: number, linhas: number, colunas: number) => chamar<void>("excel_congelar", { aba, linhas, colunas }, undefined),
  conteudo: (aba: number, l: number, c: number) => chamar<string>("excel_conteudo", { aba, l, c }, ""),
  definir: (aba: number, l: number, c: number, texto: string) => chamar<Estilo[]>("excel_definir", { aba, l, c, texto }, []),
  limpar: (aba: number, area: Area) => chamar<void>("excel_limpar", { aba, area }, undefined),
  formatar: (aba: number, area: Area, mudanca: Mudanca) => chamar<Estilo[]>("excel_formatar", { aba, area, mudanca }, []),
  largura: (aba: number, c: number, px: number) => chamar<void>("excel_largura", { aba, c, px }, undefined),
  copiar: (aba: number, area: Area) => chamar<string>("excel_copiar", { aba, area }, ""),
  colar: (aba: number, l: number, c: number, texto: string, recortar: [number, Area] | null) =>
    chamar<[number, number]>("excel_colar", { aba, l, c, texto, recortar }, [0, 0]),
  linhasColunas: (aba: number, coluna: boolean, em: number, qtd: number) => chamar<void>("excel_linhas_colunas", { aba, coluna, em, qtd }, undefined),
  abaNova: () => chamar<number>("excel_aba_nova", {}, 0),
  abaRenomear: (aba: number, nome: string) => chamar<void>("excel_aba_renomear", { aba, nome }, undefined),
  abaApagar: (aba: number) => chamar<void>("excel_aba_apagar", { aba }, undefined),
  desfazer: (refazer: boolean) => chamar<boolean>("excel_desfazer", { refazer }, false),
  autosoma: (aba: number, l: number, c: number) => chamar<string>("excel_autosoma", { aba, l, c }, "=SOMA()"),
  graficos: (aba: number) => chamar<GraficoTela[]>("excel_graficos", { aba }, []),
  criarGrafico: (aba: number, intervalo: string, tipo: string, x: number, y: number) => chamar<number>("excel_grafico_criar", { aba, intervalo, tipo, x, y }, 0),
  mudarGrafico: (aba: number, grafico: Grafico) => chamar<void>("excel_grafico_mudar", { aba, grafico }, undefined),
  apagarGrafico: (aba: number, id: number) => chamar<void>("excel_grafico_apagar", { aba, id }, undefined),
};