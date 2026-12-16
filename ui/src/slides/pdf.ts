/** PDF: um slide por página, 720 × 405 pt, com as fontes do app. */
import { ALTURA, LARGURA, corTexto, fonteTexto, pedacos, tema, type Apresentacao, type Elemento } from "./modelo";

const K = 0.75; // pt por unidade
const FONTE_PDF = { Roboto: "Roboto", "Roboto Serif": "RobotoSerif", "Roboto Mono": "RobotoMono" } as const;

/** pdfmake só entende PNG e JPEG: o resto vira PNG. */
async function paraPng(src: string): Promise<string> {
  if (/^data:image\/(png|jpe?g);/.test(src)) return src;
  const img = new Image();
  img.src = src;
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 400;
  c.height = img.naturalHeight || 300;
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

function forma(e: Extract<Elemento, { tipo: "forma" }>): any {
  const x = e.x * K, y = e.y * K, w = e.w * K, h = e.h * K;
  const tinta = { color: e.preenchimento ?? undefined, lineColor: e.borda ?? undefined, lineWidth: e.borda ? e.espessura * K : 0 };
  switch (e.forma) {
    case "elipse": return { type: "ellipse", x: x + w / 2, y: y + h / 2, r1: w / 2, r2: h / 2, ...tinta };
    case "linha": return { type: "line", x1: x, y1: y, x2: x + w, y2: y + h, lineColor: e.borda ?? "#000000", lineWidth: Math.max(1, e.espessura) * K };
    case "seta": return { type: "polyline", closePath: true, points: [[0, 0.25 * h], [w - h / 2, 0.25 * h], [w - h / 2, 0], [w, h / 2], [w - h / 2, h], [w - h / 2, 0.75 * h], [0, 0.75 * h]].map(([a, b]) => ({ x: x + a, y: y + b })), ...tinta };
    default: return { type: "rect", x, y, w, h, r: e.forma === "arredondado" ? Math.min(w, h) * 0.12 : 0, ...tinta };
  }
}

export async function definicaoPdf(a: Apresentacao): Promise<any> {
  const t = tema(a.tema);
  const content: any[] = [];
  for (const [i, s] of a.slides.entries()) {
    const pagina: any[] = [{ canvas: [{ type: "rect", x: 0, y: 0, w: LARGURA * K, h: ALTURA * K, color: s.fundo ?? t.fundo }], absolutePosition: { x: 0, y: 0 } }];
    for (const e of s.elementos) {
      if (e.tipo === "forma") pagina.push({ canvas: [forma(e)], absolutePosition: { x: 0, y: 0 } });
      else if (e.tipo === "tabela") {
        const larg = (e.w * K) / e.celulas[0].length;
        pagina.push({
          absolutePosition: { x: e.x * K, y: e.y * K },
          table: { widths: e.celulas[0].map(() => larg - 8), heights: (e.h * K) / e.celulas.length - 8, body: e.celulas.map((linha, l) => linha.map((c) => ({ text: c || " ", ...(e.cabecalho && l === 0 ? { bold: true, fillColor: t.destaque, color: t.fundo } : { color: t.texto }) }))) },
          font: FONTE_PDF[t.corpo], fontSize: e.tamanho,
          layout: { hLineColor: () => t.texto, vLineColor: () => t.texto, hLineWidth: () => 0.75, vLineWidth: () => 0.75, paddingLeft: () => 3.5, paddingRight: () => 3.5, paddingTop: () => 3.5, paddingBottom: () => 3.5 },
        });
      } else if (e.tipo === "imagem") pagina.push({ image: await paraPng(e.src), width: e.w * K, height: e.h * K, absolutePosition: { x: e.x * K, y: e.y * K } });
      else if (e.texto.trim()) {
        if (e.fundo) pagina.push({ canvas: [{ type: "rect", x: e.x * K, y: e.y * K, w: e.w * K, h: e.h * K, color: e.fundo }], absolutePosition: { x: 0, y: 0 } });
        const st = e.estilo;
        const largura = e.w * K - 10;
        const linhas = e.texto.split("\n");
        // altura aproximada para centralizar ou descer o texto na caixa
        const porLinha = Math.max(1, Math.floor(largura / (st.tamanho * 0.52)));
        const altura = linhas.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / porLinha)), 0) * st.tamanho * 1.2;
        const sobra = Math.max(0, e.h * K - 10 - altura);
        const dy = st.vertical === "meio" ? sobra / 2 : st.vertical === "base" ? sobra : 0;
        pagina.push({
          absolutePosition: { x: e.x * K + 5, y: e.y * K + 5 + dy },
          table: { widths: [largura], body: [[{
            stack: pedacos(e.texto, e.trechos).map((l) => ({
              text: [
                ...(st.marcadores && l.some((x) => !!x.t.trim()) ? [{ text: "•  " }] : []),
                ...(l.length ? l.map((x) => ({
                  text: x.t,
                  ...(x.m.negrito !== undefined ? { bold: x.m.negrito } : {}),
                  ...(x.m.italico !== undefined ? { italics: x.m.italico } : {}),
                  ...(x.m.sublinhado !== undefined ? { decoration: x.m.sublinhado ? "underline" : undefined } : {}),
                  ...(x.m.cor ? { color: x.m.cor } : {}),
                })) : [{ text: " " }]),
              ],
            })),
            font: FONTE_PDF[fonteTexto(e, t)], fontSize: st.tamanho, color: corTexto(e, t), bold: st.negrito, italics: st.italico,
            decoration: st.sublinhado ? "underline" : undefined, alignment: st.alinhar === "centro" ? "center" : st.alinhar === "direita" ? "right" : "left", lineHeight: 1.1,
          }]] },
          layout: { defaultBorder: false, paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 },
        });
      }
    }
    if (i > 0) pagina[0].pageBreak = "before";
    content.push(...pagina);
  }
  return { pageSize: { width: LARGURA * K, height: ALTURA * K }, pageMargins: [0, 0, 0, 0], content, defaultStyle: { font: "Roboto" }, info: { title: "Apresentação", creator: "Open Slides" } };
}

export async function paraPdf(a: Apresentacao): Promise<Uint8Array> {
  const { gerarPdf } = await import("../word/pdfmake");
  return gerarPdf(await definicaoPdf(a));
}