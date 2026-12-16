// Converte o documento do editor (JSON do TipTap) para .docx, .md e PDF, e lê .docx (specs/013).
import JSZip from "jszip";
import {
  AlignmentType, CommentRangeEnd, CommentRangeStart, CommentReference, Document, ExternalHyperlink, Footer, FootnoteReferenceRun, Header, PageNumber, HeadingLevel, ImageRun, LevelFormat, Packer, PageBreak, Paragraph,
  ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild,
} from "docx";
import { LARGURA_UTIL } from "./pagina";

export type Marca = { type: string; attrs?: Record<string, any> };
export type No = { type: string; attrs?: Record<string, any>; content?: No[]; text?: string; marks?: Marca[] };

export const PARTE_FIEL = "openword/documento.json";
export const FONTES: Record<string, { nome: string; pdf: string }> = {
  "Roboto": { nome: "Sem serifa", pdf: "Roboto" },
  "Roboto Serif": { nome: "Com serifa", pdf: "RobotoSerif" },
  "Roboto Mono": { nome: "Monoespaçada", pdf: "RobotoMono" },
};
const PT_POR_PX = 0.75;

const marca = (n: No, t: string) => n.marks?.find((m) => m.type === t);
const estilo = (n: No) => marca(n, "textStyle")?.attrs ?? {};
const hex = (c?: string | null) => (c && /^#?[0-9a-f]{6}$/i.test(c) ? c.replace("#", "").toUpperCase() : undefined);
const pt = (tam?: string | null) => (tam ? parseFloat(tam) * (tam.endsWith("px") ? PT_POR_PX : 1) : undefined);

/** Texto puro do documento (para contar palavras e achar o título). */
export function textoDe(n: No): string {
  if (n.text) return n.text;
  const sep = ["paragraph", "heading", "listItem", "taskItem", "tableCell", "tableHeader", "blockquote"].includes(n.type) ? "\n" : "";
  return (n.content ?? []).map(textoDe).join(sep === "\n" ? " " : "") + sep;
}
export function contarPalavras(doc: No): number {
  return (textoDe(doc).match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length;
}
/** Primeira linha com texto, para dar nome ao documento novo. */
export function tituloDe(doc: No): string {
  for (const b of doc.content ?? []) {
    const t = textoDe(b).trim();
    if (t) return t.slice(0, 80);
  }
  return "";
}

/** Títulos do documento, na ordem, para o sumário. */
export function titulosDe(doc: No): { nivel: number; texto: string }[] {
  return (doc.content ?? []).filter((n) => n.type === "heading").map((n) => ({ nivel: n.attrs?.level ?? 1, texto: textoDe(n).trim() })).filter((t) => t.texto);
}

/** Comentários do documento: um por id, com o trecho marcado. */
export function comentariosDe(doc: No): { id: string; texto: string; quando: number; trecho: string }[] {
  const mapa = new Map<string, { id: string; texto: string; quando: number; trecho: string }>();
  const ver = (n: No) => {
    const c = n.marks?.find((m) => m.type === "comentario")?.attrs;
    if (c?.id && n.text) {
      const x = mapa.get(c.id) ?? { id: c.id, texto: c.texto ?? "", quando: c.quando ?? 0, trecho: "" };
      x.trecho += n.text;
      mapa.set(c.id, x);
    }
    (n.content ?? []).forEach(ver);
  };
  ver(doc);
  return [...mapa.values()];
}

/** Notas de rodapé e comentários juntados enquanto o documento é convertido. */
type Extras = { notas: string[]; comentarios: Map<string, { n: number; texto: string; quando: number }>; titulos: { nivel: number; texto: string }[] };
let extras: Extras = { notas: [], comentarios: new Map(), titulos: [] };
const comecarExtras = (doc: No) => { extras = { notas: [], comentarios: new Map(), titulos: titulosDe(doc) }; };

/** Espaçamento entre linhas no .docx (240 = simples). */
const entre = (n: No) => (n.attrs?.entrelinhas ? { line: Math.round(240 * n.attrs.entrelinhas) } : {});
/** Recuo à esquerda no .docx (709 = 1,25 cm). */
const recuo = (n: No) => (n.attrs?.recuo ? { indent: { left: 709 * n.attrs.recuo } } : {});

/** Cabeçalho e rodapé do .docx, com o número da página se pedido. */
function cabecalhoRodape(doc: No) {
  const a = doc.attrs ?? {};
  const out: Record<string, unknown> = {};
  if (a.cabecalho) out.headers = { default: new Header({ children: [new Paragraph({ children: [new TextRun({ text: a.cabecalho, color: "666666", size: 18 })], alignment: AlignmentType.CENTER })] }) };
  if (a.rodape || a.numeroPagina) {
    const filhos: ParagraphChild[] = [];
    if (a.rodape) filhos.push(new TextRun({ text: a.rodape + (a.numeroPagina ? "  ·  " : ""), color: "666666", size: 18 }));
    if (a.numeroPagina) filhos.push(new TextRun({ children: [PageNumber.CURRENT], color: "666666", size: 18 }));
    out.footers = { default: new Footer({ children: [new Paragraph({ children: filhos, alignment: AlignmentType.CENTER })] }) };
  }
  return out;
}

// ---------- imagens ----------

export type Medida = { largura: number; altura: number };
export async function medirImagem(src: string): Promise<Medida> {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok({ largura: img.naturalWidth || 400, altura: img.naturalHeight || 300 });
    img.onerror = () => ok({ largura: 400, altura: 300 });
    img.src = src;
  });
}
function dadosDaImagem(src: string): { tipo: "png" | "jpg" | "gif" | "bmp"; bytes: Uint8Array } | null {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { tipo: m[1].toLowerCase().startsWith("jp") ? "jpg" : (m[1].toLowerCase() as "png" | "gif" | "bmp"), bytes };
}
/** Tamanho na página: a largura pedida (ou a natural), sem passar da largura útil. */
export function tamanhoNaPagina(attrs: Record<string, any> | undefined, natural: Medida): Medida {
  const pedida = Number(attrs?.width) || natural.largura;
  const largura = Math.min(pedida, LARGURA_UTIL);
  return { largura: Math.round(largura), altura: Math.round((largura * natural.altura) / Math.max(1, natural.largura)) };
}

// ---------- .docx ----------

const ALINHAMENTO: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
};

function runsDocx(nos: No[] | undefined, imagens: Map<string, Medida>, base: { italico?: boolean } = {}): ParagraphChild[] {
  const saida: ParagraphChild[] = [];
  const lista = nos ?? [];
  const idCom = (n?: No) => marca(n ?? { type: "" }, "comentario")?.attrs?.id as string | undefined;
  for (const [i, n] of lista.entries()) {
    if (n.type === "hardBreak") { saida.push(new TextRun({ text: "", break: 1 })); continue; }
    if (n.type === "image") { const r = imagemDocx(n, imagens); if (r) saida.push(r); continue; }
    if (n.type === "notaRodape") { extras.notas.push(n.attrs?.texto ?? ""); saida.push(new FootnoteReferenceRun(extras.notas.length)); continue; }
    if (n.type !== "text" || !n.text) continue;
    const com = marca(n, "comentario")?.attrs;
    let numCom = -1;
    if (com?.id) {
      if (!extras.comentarios.has(com.id)) extras.comentarios.set(com.id, { n: extras.comentarios.size, texto: com.texto ?? "", quando: com.quando ?? Date.now() });
      numCom = extras.comentarios.get(com.id)!.n;
      if (idCom(lista[i - 1]) !== com.id) saida.push(new CommentRangeStart(numCom) as any);
    }
    const s = estilo(n);
    const realce = marca(n, "highlight");
    const run = new TextRun({
      text: n.text,
      bold: !!marca(n, "bold") || undefined,
      italics: !!marca(n, "italic") || base.italico || undefined,
      underline: marca(n, "underline") || marca(n, "link") ? {} : undefined,
      strike: !!marca(n, "strike") || undefined,
      superScript: !!marca(n, "sobrescrito") || undefined,
      subScript: !!marca(n, "subscrito") || undefined,
      color: hex(s.color) ?? (marca(n, "link") ? "1A56DB" : undefined),
      shading: realce ? { type: ShadingType.CLEAR, fill: hex(realce.attrs?.color) ?? "FFF59D", color: "auto" } : undefined,
      font: s.fontFamily || (marca(n, "code") ? "Roboto Mono" : undefined),
      size: pt(s.fontSize) ? Math.round(pt(s.fontSize)! * 2) : undefined,
    });
    const link = marca(n, "link")?.attrs?.href;
    saida.push(link ? new ExternalHyperlink({ link, children: [run] }) : run);
    if (numCom >= 0 && idCom(lista[i + 1]) !== com!.id) {
      saida.push(new CommentRangeEnd(numCom) as any);
      saida.push(new TextRun({ children: [new CommentReference(numCom)] }));
    }
  }
  return saida;
}

function imagemDocx(n: No, imagens: Map<string, Medida>): ImageRun | null {
  const d = dadosDaImagem(n.attrs?.src ?? "");
  if (!d) return null;
  const t = tamanhoNaPagina(n.attrs, imagens.get(n.attrs?.src) ?? { largura: 400, altura: 300 });
  return new ImageRun({ type: d.tipo, data: d.bytes, transformation: { width: t.largura, height: t.altura } } as any);
}

function blocosDocx(nos: No[] | undefined, imagens: Map<string, Medida>, nivel = 0): (Paragraph | Table)[] {
  const saida: (Paragraph | Table)[] = [];
  for (const n of nos ?? []) {
    const alinhamento = ALINHAMENTO[n.attrs?.textAlign ?? ""];
    switch (n.type) {
      case "paragraph":
        saida.push(new Paragraph({ children: runsDocx(n.content, imagens), alignment: alinhamento, spacing: { after: 120, ...entre(n) }, ...recuo(n) }));
        break;
      case "heading": {
        const h = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][Math.min(2, (n.attrs?.level ?? 1) - 1)];
        saida.push(new Paragraph({ heading: h, children: runsDocx(n.content, imagens), alignment: alinhamento, ...(n.attrs?.entrelinhas ? { spacing: entre(n) } : {}), ...recuo(n) }));
        break;
      }
      case "blockquote":
        for (const p of n.content ?? []) saida.push(new Paragraph({ children: runsDocx(p.content, imagens, { italico: true }), indent: { left: 720 }, spacing: { after: 120 } }));
        break;
      case "bulletList":
      case "orderedList":
      case "taskList":
        for (const item of n.content ?? []) {
          const [primeiro, ...resto] = item.content ?? [];
          const prefixo = n.type === "taskList" ? [new TextRun({ text: item.attrs?.checked ? "☑ " : "☐ " })] : [];
          saida.push(new Paragraph({
            children: [...prefixo, ...runsDocx(primeiro?.content, imagens)],
            numbering: n.type === "taskList" ? undefined : { reference: n.type === "orderedList" ? "numeros" : "marcadores", level: Math.min(nivel, 2) },
            indent: n.type === "taskList" ? { left: 360 * (nivel + 1) } : undefined,
          }));
          saida.push(...blocosDocx(resto, imagens, nivel + 1));
        }
        break;
      case "table": {
        const linhas = (n.content ?? []).map((r) => new TableRow({
          tableHeader: (r.content ?? []).every((c) => c.type === "tableHeader") || undefined,
          children: (r.content ?? []).map((c) => new TableCell({
            children: (blocosDocx(c.content, imagens) as Paragraph[]).length ? (blocosDocx(c.content, imagens) as Paragraph[]) : [new Paragraph("")],
            shading: c.type === "tableHeader" ? { type: ShadingType.CLEAR, fill: "F1F3F5", color: "auto" } : undefined,
          })),
        }));
        if (linhas.length) saida.push(new Table({ rows: linhas, width: { size: 100, type: WidthType.PERCENTAGE } }));
        saida.push(new Paragraph(""));
        break;
      }
      case "image": { const r = imagemDocx(n, imagens); if (r) saida.push(new Paragraph({ children: [r] })); break; }
      case "horizontalRule":
        saida.push(new Paragraph({ border: { bottom: { style: "single", size: 6, color: "BBBBBB", space: 1 } } as any }));
        break;
      case "quebraPagina":
        saida.push(new Paragraph({ children: [new PageBreak()] }));
        break;
      case "sumario":
        saida.push(new Paragraph({ children: [new TextRun({ text: "Sumário", bold: true, size: 32 })], spacing: { after: 160 } }));
        for (const t of extras.titulos) saida.push(new Paragraph({ children: [new TextRun({ text: t.texto, bold: t.nivel === 1 || undefined })], indent: { left: 360 * (t.nivel - 1) }, spacing: { after: 60 } }));
        saida.push(new Paragraph(""));
        break;
      case "codeBlock":
        saida.push(new Paragraph({ children: [new TextRun({ text: textoDe(n), font: "Roboto Mono" })] }));
        break;
    }
  }
  return saida;
}

function imagensDe(n: No, acc: string[] = []): string[] {
  if (n.type === "image" && n.attrs?.src) acc.push(n.attrs.src);
  (n.content ?? []).forEach((c) => imagensDe(c, acc));
  return acc;
}

async function sha256(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Gera o .docx e junta a cópia exata do documento (para reabrir sem perder nada). */
export async function paraDocx(doc: No, titulo: string, medir: (src: string) => Promise<Medida> = medirImagem): Promise<Uint8Array> {
  const imagens = new Map<string, Medida>();
  for (const src of new Set(imagensDe(doc))) imagens.set(src, await medir(src));
  comecarExtras(doc);
  const corpo = blocosDocx(doc.content, imagens);
  const niveis = (formato: (typeof LevelFormat)[keyof typeof LevelFormat], textos: string[]) =>
    textos.map((text, level) => ({ level, format: formato, text, alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } } }));
  const documento = new Document({
    creator: "Open Word",
    title: titulo,
    styles: { default: { document: { run: { font: "Roboto", size: 24 } } } },
    numbering: {
      config: [
        { reference: "numeros", levels: niveis(LevelFormat.DECIMAL, ["%1.", "%2.", "%3."]) },
        { reference: "marcadores", levels: niveis(LevelFormat.BULLET, ["•", "◦", "▪"]) },
      ],
    },
    footnotes: Object.fromEntries(extras.notas.map((t, i) => [i + 1, { children: [new Paragraph(t)] }])),
    comments: { children: [...extras.comentarios.values()].map((c) => ({ id: c.n, author: "Open Word", initials: "OW", date: new Date(c.quando || Date.now()), children: [new Paragraph(c.texto)] })) },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1417, bottom: 1417, left: 1417, right: 1417 } } },
      ...cabecalhoRodape(doc),
      children: corpo,
    }],
  });
  const zip = await JSZip.loadAsync(await (await Packer.toBlob(documento)).arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("string");
  zip.file(PARTE_FIEL, JSON.stringify({ versao: 1, hash: await sha256(xml), doc }));
  const tipos = await zip.file("[Content_Types].xml")!.async("string");
  if (!tipos.includes('Extension="json"')) zip.file("[Content_Types].xml", tipos.replace("<Types ", "<Types ").replace(/(<Types[^>]*>)/, '$1<Default Extension="json" ContentType="application/json"/>'));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** Lê um .docx: a cópia exata se o arquivo não foi mexido fora; senão converte. */
export async function deDocx(bytes: Uint8Array): Promise<{ doc?: No; html?: string; fiel: boolean }> {
  const zip = await JSZip.loadAsync(bytes);
  const fiel = zip.file(PARTE_FIEL);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("esse arquivo não é um documento .docx");
  if (fiel) {
    try {
      const j = JSON.parse(await fiel.async("string"));
      if (j?.doc && j.hash === (await sha256(xml))) return { doc: j.doc, fiel: true };
    } catch { /* segue para a conversão */ }
  }
  const mammoth = (await import("mammoth/mammoth.browser.js")).default as any;
  const r = await mammoth.convertToHtml(
    { arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) },
    { convertImage: mammoth.images.imgElement((img: any) => img.read("base64").then((b: string) => ({ src: `data:${img.contentType};base64,${b}` }))) },
  );
  return { html: r.value, fiel: false };
}

// ---------- .md ----------

/** O leitor de Markdown não entende "- [ ]": transforma esses itens em lista de tarefas. */
export function tarefasDoMarkdown(html: string): string {
  return html.replace(/<ul>((?:(?!<\/?ul>)[\s\S])*?)<\/ul>/g, (lista, itens: string) => {
    if (!/<li>(?:<p>)?\[[ xX]\]\s/.test(itens)) return lista;
    const novos = itens.replace(/<li>(<p>)?\[([ xX])\]\s/g, (_m, p, x) => `<li data-type="taskItem" data-checked="${x.trim() ? "true" : "false"}">${p ?? ""}`);
    return `<ul data-type="taskList">${novos}</ul>`;
  });
}

function inlineMd(nos: No[] | undefined, imagens: (src: string, alt: string) => string, notas: string[] = []): string {
  return (nos ?? []).map((n) => {
    if (n.type === "hardBreak") return "  \n";
    if (n.type === "notaRodape") { notas.push(n.attrs?.texto ?? ""); return `[^${notas.length}]`; }
    if (n.type === "image") return imagens(n.attrs?.src ?? "", n.attrs?.alt ?? "");
    if (n.type !== "text") return "";
    let t = (n.text ?? "").replace(/([\\`*_[\]#<>])/g, "\\$1");
    if (marca(n, "code")) t = "`" + (n.text ?? "") + "`";
    if (marca(n, "bold")) t = `**${t}**`;
    if (marca(n, "italic")) t = `*${t}*`;
    if (marca(n, "strike")) t = `~~${t}~~`;
    const link = marca(n, "link")?.attrs?.href;
    if (link) t = `[${t}](${link})`;
    return t;
  }).join("");
}

/** Markdown do documento. As imagens viram arquivos em `pasta/` (devolvidas em base64). */
export function paraMarkdown(doc: No, pasta: string): { md: string; imagens: [string, string][] } {
  const imagens: [string, string][] = [];
  const img = (src: string, alt: string) => {
    const m = /^data:image\/([a-z+]+);base64,(.+)$/i.exec(src);
    if (!m) return src ? `![${alt}](${src})` : "";
    const nome = `imagem-${imagens.length + 1}.${m[1].replace("jpeg", "jpg").replace("svg+xml", "svg")}`;
    imagens.push([nome, m[2]]);
    return `![${alt}](${encodeURI(pasta)}/${nome})`;
  };
  const notas: string[] = [];
  const inl = (nos: No[] | undefined, im: typeof img) => inlineMd(nos, im, notas);
  const bloco = (n: No, recuo = ""): string => {
    switch (n.type) {
      case "sumario": return titulosDe(doc).map((t) => "  ".repeat(t.nivel - 1) + "- " + t.texto).join("\n");
      case "paragraph": return recuo + inl(n.content, img);
      case "heading": return "#".repeat(n.attrs?.level ?? 1) + " " + inl(n.content, img);
      case "blockquote": return (n.content ?? []).map((c) => bloco(c)).join("\n\n").split("\n").map((l) => "> " + l).join("\n");
      case "bulletList": case "orderedList": case "taskList":
        return (n.content ?? []).map((item, i) => {
          const marcador = n.type === "orderedList" ? `${(n.attrs?.start ?? 1) + i}. ` : n.type === "taskList" ? `- [${item.attrs?.checked ? "x" : " "}] ` : "- ";
          const [primeiro, ...resto] = item.content ?? [];
          const sub = resto.map((r) => bloco(r, recuo + "  ")).join("\n");
          return recuo + marcador + inl(primeiro?.content, img) + (sub ? "\n" + sub : "");
        }).join("\n");
      case "table": {
        const linhas = (n.content ?? []).map((r) => (r.content ?? []).map((c) => (c.content ?? []).map((p) => inl(p.content, img)).join(" ").replace(/\|/g, "\\|").replace(/\n/g, " ")));
        if (!linhas.length) return "";
        const cols = Math.max(...linhas.map((l) => l.length));
        const fmt = (l: string[]) => "| " + Array.from({ length: cols }, (_, i) => l[i] ?? "").join(" | ") + " |";
        return [fmt(linhas[0]), "| " + Array(cols).fill("---").join(" | ") + " |", ...linhas.slice(1).map(fmt)].join("\n");
      }
      case "image": return img(n.attrs?.src ?? "", n.attrs?.alt ?? "");
      case "horizontalRule": return "---";
      case "quebraPagina": return "<!-- quebra de página -->";
      case "codeBlock": return "```\n" + textoDe(n).replace(/\n$/, "") + "\n```";
      default: return "";
    }
  };
  let md = (doc.content ?? []).map((n) => bloco(n)).filter((b) => b !== "").join("\n\n") + "\n";
  if (notas.length) md += "\n" + notas.map((t, i) => `[^${i + 1}]: ${t}`).join("\n") + "\n";
  return { md, imagens };
}

/** O que o .md não guarda: para avisar antes de salvar nesse formato. */
export function perdeNoMarkdown(doc: No): boolean {
  let perde = false;
  const ver = (n: No) => {
    if (n.attrs?.textAlign && n.attrs.textAlign !== "left") perde = true;
    if (n.type === "notaRodape" || n.type === "sumario" || n.attrs?.entrelinhas || n.attrs?.recuo || n.attrs?.cabecalho || n.attrs?.rodape || n.attrs?.numeroPagina) perde = true;
    if (n.marks?.some((m) => ["underline", "highlight", "comentario", "sobrescrito", "subscrito"].includes(m.type) || (m.type === "textStyle" && Object.values(m.attrs ?? {}).some(Boolean)))) perde = true;
    (n.content ?? []).forEach(ver);
  };
  ver(doc);
  return perde;
}

// ---------- PDF (pdfmake) ----------

const TAM_TITULO = [0, 22, 17, 14];

function runsPdf(nos: No[] | undefined, base: Record<string, any> = {}): any[] {
  const saida: any[] = [];
  for (const n of nos ?? []) {
    if (n.type === "hardBreak") { saida.push({ text: "\n" }); continue; }
    if (n.type === "notaRodape") { extras.notas.push(n.attrs?.texto ?? ""); saida.push({ ...base, text: String(extras.notas.length), sup: true }); continue; }
    if (n.type !== "text" || !n.text) continue;
    const s = estilo(n);
    const dec = [marca(n, "underline") || marca(n, "link") ? "underline" : null, marca(n, "strike") ? "lineThrough" : null].filter(Boolean);
    saida.push({
      ...base,
      text: n.text,
      bold: !!marca(n, "bold") || base.bold || undefined,
      italics: !!marca(n, "italic") || base.italics || undefined,
      decoration: dec.length > 1 ? dec : dec[0] ?? undefined,
      color: s.color || (marca(n, "link") ? "#1a56db" : base.color),
      background: marca(n, "highlight") ? marca(n, "highlight")!.attrs?.color || "#fff59d" : undefined,
      font: FONTES[s.fontFamily]?.pdf ?? (marca(n, "code") ? "RobotoMono" : base.font),
      fontSize: pt(s.fontSize) ?? base.fontSize,
      link: marca(n, "link")?.attrs?.href,
      sup: !!marca(n, "sobrescrito") || undefined,
      sub: !!marca(n, "subscrito") || undefined,
    });
  }
  return saida.length ? saida : [{ text: " " }];
}

function blocosPdf(nos: No[] | undefined, imagens: Map<string, Medida>): any[] {
  const saida: any[] = [];
  for (const n of nos ?? []) {
    const alignment = n.attrs?.textAlign && n.attrs.textAlign !== "left" ? n.attrs.textAlign : undefined;
    switch (n.type) {
      case "paragraph":
        if ((n.content ?? []).length === 1 && n.content![0].type === "image") { saida.push(...blocosPdf(n.content, imagens)); break; }
        saida.push({ text: runsPdf(n.content), alignment, margin: [(n.attrs?.recuo ?? 0) * 35.43, 0, 0, 6], lineHeight: n.attrs?.entrelinhas ? n.attrs.entrelinhas * 1.15 : undefined });
        break;
      case "heading": {
        const nv = Math.min(3, n.attrs?.level ?? 1);
        saida.push({ text: runsPdf(n.content, { bold: true, fontSize: TAM_TITULO[nv] }), alignment, margin: [(n.attrs?.recuo ?? 0) * 35.43, nv === 1 ? 10 : 8, 0, 6] });
        break;
      }
      case "blockquote":
        saida.push({ stack: blocosPdf(n.content, imagens), margin: [18, 2, 0, 6], color: "#555555", italics: true });
        break;
      case "bulletList": case "orderedList": case "taskList": {
        const itens = (n.content ?? []).map((item) => {
          const conteudo = blocosPdf(item.content, imagens);
          if (n.type === "taskList" && item.attrs?.checked) conteudo.forEach((c) => { c.decoration = "lineThrough"; c.color = "#888888"; });
          return { stack: conteudo };
        });
        saida.push(n.type === "orderedList" ? { ol: itens, start: n.attrs?.start ?? 1, margin: [0, 0, 0, 6] }
          : { ul: itens, type: n.type === "taskList" ? "square" : undefined, margin: [0, 0, 0, 6] });
        break;
      }
      case "table": {
        const linhas = n.content ?? [];
        if (!linhas.length) break;
        const cols = Math.max(...linhas.map((r) => (r.content ?? []).length));
        const cab = linhas.findIndex((r) => !(r.content ?? []).every((c) => c.type === "tableHeader"));
        saida.push({
          table: {
            headerRows: Math.max(0, cab === -1 ? linhas.length : cab),
            widths: Array(cols).fill("*"),
            body: linhas.map((r) => Array.from({ length: cols }, (_, i) => {
              const c = (r.content ?? [])[i];
              return { stack: c ? blocosPdf(c.content, imagens) : [""], fillColor: c?.type === "tableHeader" ? "#f1f3f5" : undefined, bold: c?.type === "tableHeader" || undefined };
            })),
          },
          layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => "#bbbbbb", vLineColor: () => "#bbbbbb", paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 3, paddingBottom: () => 1 },
          margin: [0, 2, 0, 8],
        });
        break;
      }
      case "image": {
        const src = n.attrs?.src ?? "";
        if (!/^data:image\/(png|jpe?g);/i.test(src)) break;
        const t = tamanhoNaPagina(n.attrs, imagens.get(src) ?? { largura: 400, altura: 300 });
        saida.push({ image: src, width: t.largura * PT_POR_PX, margin: [0, 2, 0, 6] });
        break;
      }
      case "horizontalRule":
        saida.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: LARGURA_UTIL * PT_POR_PX, y2: 0, lineWidth: 0.5, lineColor: "#bbbbbb" }], margin: [0, 6, 0, 8] });
        break;
      case "quebraPagina":
        saida.push({ text: "", pageBreak: "after" });
        break;
      case "sumario":
        saida.push({ text: "Sumário", bold: true, fontSize: 16, margin: [0, 0, 0, 8] });
        for (const t of extras.titulos) saida.push({ text: t.texto, bold: t.nivel === 1 || undefined, margin: [14 * (t.nivel - 1), 0, 0, 3] });
        saida.push({ text: " ", margin: [0, 0, 0, 6] });
        break;
      case "codeBlock":
        saida.push({ text: textoDe(n), font: "RobotoMono", fontSize: 10, background: "#f1f3f5", margin: [0, 0, 0, 6] });
        break;
    }
  }
  return saida;
}

/** Definição do PDF: A4, margens de 2,5 cm, as fontes do editor. */
export function definicaoPdf(doc: No, titulo: string, imagens: Map<string, Medida>): any {
  comecarExtras(doc);
  const content = blocosPdf(doc.content, imagens);
  if (extras.notas.length) {
    content.push({ canvas: [{ type: "line", x1: 0, y1: 0, x2: 150, y2: 0, lineWidth: 0.5, lineColor: "#888888" }], margin: [0, 14, 0, 6] });
    extras.notas.forEach((t, i) => content.push({ text: [{ text: `${i + 1} `, sup: true }, t], fontSize: 9.5, margin: [0, 0, 0, 2] }));
  }
  const a = doc.attrs ?? {};
  const pe = (t: string) => ({ text: t, alignment: "center", fontSize: 9, color: "#666666" });
  return {
    header: a.cabecalho ? () => ({ ...pe(a.cabecalho), margin: [70.87, 34, 70.87, 0] }) : undefined,
    footer: a.rodape || a.numeroPagina ? (atual: number) => ({ ...pe([a.rodape, a.numeroPagina ? String(atual) : ""].filter(Boolean).join("  ·  ")), margin: [70.87, 30, 70.87, 0] }) : undefined,
    pageSize: "A4",
    pageMargins: [70.87, 70.87, 70.87, 70.87],
    info: { title: titulo, creator: "Open Word" },
    defaultStyle: { font: "Roboto", fontSize: 12, lineHeight: 1.25 },
    content,
  };
}

/** Imagens que o PDF não aceita (gif, webp…) viram PNG. */
async function paraPng(src: string): Promise<string> {
  if (/^data:image\/(png|jpe?g);/i.test(src)) return src;
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext("2d")!.drawImage(img, 0, 0);
      ok(c.toDataURL("image/png"));
    };
    img.onerror = () => ok("");
    img.src = src;
  });
}

export async function paraPdf(doc: No, titulo: string): Promise<Uint8Array> {
  const troca = new Map<string, string>();
  for (const src of new Set(imagensDe(doc))) troca.set(src, await paraPng(src));
  const trocar = (n: No): No => ({ ...n, attrs: n.type === "image" ? { ...n.attrs, src: troca.get(n.attrs?.src) ?? "" } : n.attrs, content: n.content?.map(trocar) });
  const d2 = trocar(doc);
  const imagens = new Map<string, Medida>();
  for (const src of new Set(imagensDe(d2))) if (src) imagens.set(src, await medirImagem(src));
  const { gerarPdf } = await import("./pdfmake");
  return gerarPdf(definicaoPdf(d2, titulo, imagens));
}