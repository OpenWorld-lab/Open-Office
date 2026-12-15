import { chamar } from "../api";

export type Recente = { caminho: string; titulo: string; aberto_em: number };
export type Rascunho = { id: string; titulo: string; alterado_em: number };

export const wordApi = {
  ler: (caminho: string) => chamar<string>("word_ler", { caminho }, ""),
  gravar: (caminho: string, base64: string, guardarOriginal: boolean) => chamar<string | null>("word_gravar", { caminho, base64, guardarOriginal }, null),
  gravarImagens: (pasta: string, imagens: [string, string][]) => chamar<void>("word_gravar_imagens", { pasta, imagens }, undefined),
  existe: (caminho: string) => chamar<boolean>("word_existe", { caminho }, false),
  marcarRecente: (caminho: string, titulo: string) => chamar<void>("word_marcar_recente", { caminho, titulo }, undefined),
  recentes: () => chamar<Recente[]>("word_recentes", {}, []),
  esquecer: (caminho: string) => chamar<void>("word_esquecer", { caminho }, undefined),
  rascunhos: () => chamar<Rascunho[]>("word_rascunhos", {}, []),
  guardarRascunho: (id: string, json: string) => chamar<void>("word_guardar_rascunho", { id, json }, undefined),
  lerRascunho: (id: string) => chamar<string>("word_ler_rascunho", { id }, ""),
  apagarRascunho: (id: string) => chamar<void>("word_apagar_rascunho", { id }, undefined),
};

/** Bytes <-> base64 sem estourar a pilha. */
export function paraBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
export function deBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const nomeDoArquivo = (caminho: string) => caminho.split(/[\\/]/).pop() ?? caminho;
export const semExtensao = (nome: string) => nome.replace(/\.[^.]+$/, "");
export const extensao = (caminho: string) => (caminho.match(/\.([^.\\/]+)$/)?.[1] ?? "").toLowerCase();