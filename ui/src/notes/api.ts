import { chamar } from "../api";

export type Pasta = { id: number; pai_id: number | null; nome: string; notas: number };
export type Resumo = {
  id: number; titulo: string; trecho: string; fixada: boolean;
  pasta_id: number | null; alterada_em: number; apagada_em: number | null;
};
export type Nota = Resumo & { texto: string; etiquetas: string[]; criada_em: number };
export type Versao = { id: number; texto: string; criada_em: number };
export type Etiqueta = { nome: string; notas: number };
export type Filtro =
  | { tipo: "todas" } | { tipo: "fixadas" } | { tipo: "lixeira" }
  | { tipo: "pasta"; id: number } | { tipo: "etiqueta"; nome: string };

export const notasApi = {
  pastas: () => chamar<Pasta[]>("notas_pastas", {}, []),
  criarPasta: (nome: string, paiId: number | null) => chamar<number>("notas_criar_pasta", { nome, paiId }, 0),
  renomearPasta: (id: number, nome: string) => chamar<void>("notas_renomear_pasta", { id, nome }, undefined),
  apagarPasta: (id: number) => chamar<void>("notas_apagar_pasta", { id }, undefined),
  listar: (filtro: Filtro, busca: string) => chamar<Resumo[]>("notas_listar", { filtro, busca: busca || null }, []),
  ler: (id: number) => chamar<Nota | null>("notas_ler", { id }, null),
  criar: (pastaId: number | null) => chamar<number>("notas_criar", { pastaId }, 0),
  salvar: (id: number, texto: string) => chamar<string>("notas_salvar", { id, texto }, ""),
  versoes: (id: number) => chamar<Versao[]>("notas_versoes", { id }, []),
  restaurarVersao: (id: number, versaoId: number) => chamar<void>("notas_restaurar_versao", { id, versaoId }, undefined),
  fixar: (id: number, fixada: boolean) => chamar<void>("notas_fixar", { id, fixada }, undefined),
  mover: (id: number, pastaId: number | null) => chamar<void>("notas_mover", { id, pastaId }, undefined),
  apagar: (id: number) => chamar<void>("notas_apagar", { id }, undefined),
  restaurar: (id: number) => chamar<void>("notas_restaurar", { id }, undefined),
  apagarParaSempre: (id: number) => chamar<void>("notas_apagar_para_sempre", { id }, undefined),
  esvaziarLixeira: () => chamar<number>("notas_esvaziar_lixeira", {}, 0),
  etiquetas: () => chamar<Etiqueta[]>("notas_etiquetas", {}, []),
  definirEtiquetas: (id: number, nomes: string[]) => chamar<void>("notas_definir_etiquetas", { id, nomes }, undefined),
  salvarAnexo: (base64: string, ext: string) => chamar<string>("notas_salvar_anexo", { base64, ext }, ""),
  exportar: (id: number, arquivo: string) => chamar<void>("notas_exportar", { id, arquivo }, undefined),
  exportarPasta: (id: number, destino: string) => chamar<number>("notas_exportar_pasta", { id, destino }, 0),
  importar: (arquivos: string[], pastaId: number | null) => chamar<number[]>("notas_importar", { arquivos, pastaId }, []),
};

/** Pastas em ordem de árvore, com o nível de cada uma. */
export function arvore(pastas: Pasta[]): (Pasta & { nivel: number })[] {
  const filhos = new Map<number | null, Pasta[]>();
  for (const p of pastas) {
    const pai = p.pai_id !== null && pastas.some((x) => x.id === p.pai_id) ? p.pai_id : null;
    filhos.set(pai, [...(filhos.get(pai) ?? []), p]);
  }
  const saida: (Pasta & { nivel: number })[] = [];
  const andar = (pai: number | null, nivel: number) => {
    for (const p of filhos.get(pai) ?? []) {
      saida.push({ ...p, nivel });
      andar(p.id, nivel + 1);
    }
  };
  andar(null, 0);
  return saida;
}