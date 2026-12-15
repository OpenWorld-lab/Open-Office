import { chamar } from "../api";

export type Lista = { id: number; nome: string; pendentes: number };
export type Coluna = { id: number; nome: string };
export type Tarefa = {
  id: number; lista_id: number; lista: string; coluna_id: number | null; pai_id: number | null;
  titulo: string; notas: string; prazo: number | null; prazo_com_hora: boolean; lembrete: number | null;
  repeticao: string | null; prioridade: number; feita: boolean; feita_em: number | null;
  etiquetas: string[]; sub_feitas: number; sub_total: number;
};
export type Campos = Pick<Tarefa, "titulo" | "notas" | "prazo" | "prazo_com_hora" | "lembrete" | "repeticao" | "prioridade">;
export type Filtro = { tipo: "hoje" } | { tipo: "lista"; id: number; concluidas: boolean } | { tipo: "etiqueta"; nome: string };
export type Conclusao = { repetiu: boolean; prazo: number | null };

export const tarefasApi = {
  listas: () => chamar<{ listas: Lista[]; hoje: number; etiquetas: [string, number][] }>("tarefas_listas", {}, { listas: [], hoje: 0, etiquetas: [] }),
  criarLista: (nome: string) => chamar<number>("tarefas_criar_lista", { nome }, 0),
  renomearLista: (id: number, nome: string) => chamar<void>("tarefas_renomear_lista", { id, nome }, undefined),
  apagarLista: (id: number) => chamar<void>("tarefas_apagar_lista", { id }, undefined),
  abrirLista: (id: number) => chamar<void>("tarefas_abrir_lista", { id }, undefined),
  colunas: (listaId: number) => chamar<Coluna[]>("tarefas_colunas", { listaId }, []),
  criarColuna: (listaId: number, nome: string) => chamar<number>("tarefas_criar_coluna", { listaId, nome }, 0),
  renomearColuna: (id: number, nome: string) => chamar<void>("tarefas_renomear_coluna", { id, nome }, undefined),
  apagarColuna: (id: number) => chamar<void>("tarefas_apagar_coluna", { id }, undefined),
  listar: (filtro: Filtro) => chamar<Tarefa[]>("tarefas_listar", { filtro }, []),
  ler: (id: number) => chamar<Tarefa | null>("tarefas_ler", { id }, null),
  subtarefas: (id: number) => chamar<Tarefa[]>("tarefas_subtarefas", { id }, []),
  criar: (listaId: number, paiId: number | null, titulo: string, prazo: number | null) =>
    chamar<number>("tarefas_criar", { listaId, paiId, titulo, prazo }, 0),
  atualizar: (id: number, campos: Campos) => chamar<void>("tarefas_atualizar", { id, campos }, undefined),
  concluir: (id: number, feita: boolean) => chamar<Conclusao>("tarefas_concluir", { id, feita }, { repetiu: false, prazo: null }),
  reordenar: (ids: number[]) => chamar<void>("tarefas_reordenar", { ids }, undefined),
  moverColuna: (id: number, colunaId: number, ordem: number[]) =>
    chamar<Conclusao>("tarefas_mover_coluna", { id, colunaId, ordem }, { repetiu: false, prazo: null }),
  moverLista: (id: number, listaId: number) => chamar<void>("tarefas_mover_lista", { id, listaId }, undefined),
  apagar: (id: number) => chamar<void>("tarefas_apagar", { id }, undefined),
  definirEtiquetas: (id: number, nomes: string[]) => chamar<void>("tarefas_definir_etiquetas", { id, nomes }, undefined),
  exportar: (listaId: number, arquivo: string) => chamar<void>("tarefas_exportar", { listaId, arquivo }, undefined),
  importar: (arquivo: string) => chamar<number>("tarefas_importar", { arquivo }, 0),
  lembretesNaTela: () => chamar<Tarefa[]>("lembretes_na_tela", {}, []),
  adiar: (id: number) => chamar<void>("lembrete_adiar", { id }, undefined),
  dispensar: (id: number) => chamar<void>("lembrete_dispensar", { id }, undefined),
};