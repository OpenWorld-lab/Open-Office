import { invoke } from "@tauri-apps/api/core";

/** true quando a interface roda dentro do Open Office (e não só no navegador). */
export const dentroDoApp = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** Chama o núcleo; fora do app devolve `padrao`, para a interface abrir no navegador. */
export async function chamar<T>(comando: string, args: Record<string, unknown>, padrao: T): Promise<T> {
  if (!dentroDoApp) return padrao;
  return invoke<T>(comando, args);
}

export type Info = { versao: string; pasta_dados: string; versao_banco: number };
export type Recente = { app: string; item_id: number; titulo: string; aberto_em: number; caminho: string | null };
export type Achado = { app: string; item_id: number; titulo: string; trecho: string };

export type Copia = { arquivo: string; dia: string; tamanho: number };

export const api = {
  atualizacaoPronta: () => chamar<string | null>("atualizacao_pronta", {}, null),
  backups: () => chamar<Copia[]>("backup_listar", {}, []),
  fazerBackup: (destino: string) => chamar<void>("backup_fazer", { destino }, undefined),
  restaurar: (origem: string) => chamar<string>("backup_restaurar", { origem }, ""),
  info: () => chamar<Info | null>("info", {}, null),
  recentes: () => chamar<Recente[]>("recentes", {}, []),
  buscar: (texto: string) => chamar<Achado[]>("buscar", { texto }, []),
  configLer: (chave: string) => chamar<string | null>("config_ler", { chave }, null),
  configGravar: (chave: string, valor: string) => chamar<void>("config_gravar", { chave, valor }, undefined),
  abrirApp: (id: string, itemId: number | null = null, tipo: "nota" | "lista" | "tarefa" | "evento" | null = null, caminho: string | null = null) =>
    chamar<void>("abrir_app", { id, itemId, tipo, caminho }, undefined),
};