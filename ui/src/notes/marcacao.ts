export type Mudanca = { from: number; to?: number; insert: string };

/**
 * Liga ou desliga uma marcação (`**`, `*`, `~~`) em volta da seleção.
 * Devolve as mudanças e a nova seleção.
 */
export function alternarMarcacao(doc: string, de: number, ate: number, m: string): { mudancas: Mudanca[]; de: number; ate: number } {
  const antes = doc.slice(Math.max(0, de - m.length), de);
  const depois = doc.slice(ate, ate + m.length);
  // `*` dentro de `**negrito**` não é itálico: aí adiciona em vez de tirar.
  const dentroDeNegrito = m === "*" && doc.slice(Math.max(0, de - 2), de) === "**" && doc.slice(Math.max(0, de - 3), de) !== "***";
  if (antes === m && depois === m && !dentroDeNegrito) {
    return {
      mudancas: [
        { from: de - m.length, to: de, insert: "" },
        { from: ate, to: ate + m.length, insert: "" },
      ],
      de: de - m.length,
      ate: ate - m.length,
    };
  }
  return { mudancas: [{ from: de, insert: m }, { from: ate, insert: m }], de: de + m.length, ate: ate + m.length };
}

/** Extensão do arquivo de imagem a partir do tipo (image/png -> png). */
export function extensaoDaImagem(tipo: string, nome = ""): string | null {
  const porTipo: Record<string, string> = {
    "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
    "image/bmp": "bmp", "image/avif": "avif", "image/svg+xml": "svg",
  };
  if (porTipo[tipo]) return porTipo[tipo];
  const ext = nome.split(".").pop()?.toLowerCase() ?? "";
  return Object.values(porTipo).includes(ext) || ext === "jpeg" ? ext : null;
}

/** Bytes para base64 em pedaços, sem estourar a pilha com imagens grandes. */
export function paraBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}