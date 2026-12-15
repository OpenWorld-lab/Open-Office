import { chamar } from "../api";

export type Agenda = { id: number; nome: string; cor: string; visivel: boolean; url: string | null; atualizada_em: number | null; erro: string | null };
export type Evento = {
  id: number; agenda_id: number; titulo: string; local: string; notas: string; inicio: number; fim: number;
  dia_inteiro: boolean; regra: string | null; lembrete_min: number | null; pai_id?: number | null; ocorrencia?: number | null;
};
export type Ocorrencia = {
  evento_id: number; agenda_id: number; cor: string; titulo: string; local: string; inicio: number; fim: number;
  dia_inteiro: boolean; repete: boolean; somente_leitura: boolean; ocorrencia: number;
};
export type TarefaNoDia = { id: number; titulo: string; prazo: number; com_hora: boolean; lista: string };
export type Periodo = { eventos: Ocorrencia[]; tarefas: TarefaNoDia[]; mostrar_tarefas: boolean };
export type Alcance = "este" | "seguintes" | "todos";
export type Aviso = { evento_id: number; ocorrencia: number; titulo: string; inicio: number; dia_inteiro: boolean; agenda: string; cor: string };

export const calApi = {
  agendas: () => chamar<Agenda[]>("cal_agendas", {}, []),
  periodo: (de: number, ate: number) => chamar<Periodo>("cal_periodo", { de, ate }, { eventos: [], tarefas: [], mostrar_tarefas: true }),
  criarAgenda: (nome: string, cor: string) => chamar<number>("cal_criar_agenda", { nome, cor }, 0),
  atualizarAgenda: (a: Agenda) => chamar<void>("cal_atualizar_agenda", { id: a.id, nome: a.nome, cor: a.cor, visivel: a.visivel }, undefined),
  apagarAgenda: (id: number) => chamar<void>("cal_apagar_agenda", { id }, undefined),
  ler: (id: number) => chamar<Evento | null>("cal_ler", { id }, null),
  salvar: (evento: Evento, alcance: Alcance, ocorrencia: number | null) => chamar<number>("cal_salvar", { evento, alcance, ocorrencia }, 0),
  apagar: (id: number, alcance: Alcance, ocorrencia: number | null) => chamar<void>("cal_apagar", { id, alcance, ocorrencia }, undefined),
  mostrarTarefas: (mostrar: boolean) => chamar<void>("cal_mostrar_tarefas", { mostrar }, undefined),
  exportar: (agendaId: number, arquivo: string) => chamar<void>("cal_exportar", { agendaId, arquivo }, undefined),
  importar: (arquivo: string, cor: string) => chamar<number>("cal_importar", { arquivo, cor }, 0),
  assinar: (nome: string, cor: string, url: string) => chamar<number>("cal_assinar", { nome, cor, url }, 0),
  atualizarAssinaturas: (id: number | null, forcar: boolean) => chamar<void>("cal_atualizar_assinaturas", { id, forcar }, undefined),
  avisosNaTela: () => chamar<Aviso[]>("cal_avisos_na_tela", {}, []),
  adiar: (eventoId: number, ocorrencia: number) => chamar<void>("cal_adiar", { eventoId, ocorrencia }, undefined),
  dispensar: (eventoId: number, ocorrencia: number) => chamar<void>("cal_dispensar", { eventoId, ocorrencia }, undefined),
};

export const CORES = ["#e2445c", "#f28c28", "#e5b80b", "#2bb673", "#1aa3d6", "#4c6ef5", "#8a4fd8", "#d63384", "#6c757d"];