import { chamar } from "../api";
import type { Recente, Rascunho } from "../word/api";

export const slidesApi = {
  marcarRecente: (caminho: string, titulo: string) => chamar<void>("slides_marcar_recente", { caminho, titulo }, undefined),
  recentes: () => chamar<Recente[]>("slides_recentes", {}, []),
  rascunhos: () => chamar<Rascunho[]>("slides_rascunhos", {}, []),
  guardarRascunho: (id: string, json: string) => chamar<void>("slides_guardar_rascunho", { id, json }, undefined),
  lerRascunho: (id: string) => chamar<string>("slides_ler_rascunho", { id }, ""),
  apagarRascunho: (id: string) => chamar<void>("slides_apagar_rascunho", { id }, undefined),
  /** true se abriu a janela da plateia no outro monitor. */
  plateia: (abrir: boolean) => chamar<boolean>("slides_plateia", { abrir }, false),
};

/** Lê uma imagem e encolhe para no máximo 1920 px (arquivos leves). */
export async function lerImagem(arquivo: Blob): Promise<{ src: string; w: number; h: number }> {
  const url = await new Promise<string>((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => erro(r.error);
    r.readAsDataURL(arquivo);
  });
  const img = new Image();
  img.src = url;
  await img.decode();
  const w = img.naturalWidth || 400, h = img.naturalHeight || 300;
  const f = Math.min(1, 1920 / Math.max(w, h));
  if (f >= 1 || /svg/.test(url.slice(0, 30))) return { src: url, w, h };
  const c = document.createElement("canvas");
  c.width = Math.round(w * f);
  c.height = Math.round(h * f);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  const jpeg = /image\/jpe?g/.test(url.slice(0, 30));
  return { src: c.toDataURL(jpeg ? "image/jpeg" : "image/png", 0.9), w: c.width, h: c.height };
}