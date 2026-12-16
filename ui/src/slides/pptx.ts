/** .pptx: gravar (pptxgenjs + transições e animações no XML) e ler (de qualquer programa). */
import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";
import {
  ALTURA, LARGURA, caixaTexto, corTexto, estiloPadrao, fonteTexto, juntar, novoId, pedacos, porLetra, tema, tituloDe,
  type Marca, type Trecho, type Apresentacao, type Elemento, type Fonte, type Layout, type Papel, type Slide, type Texto, type TipoForma, type Transicao,
} from "./modelo";

export const PARTE_FIEL = "openslides/apresentacao.json";
const POL = 1 / 96; // polegadas por unidade
const EMU = 9525; // EMU por unidade
const hex = (c: string) => c.replace("#", "").toUpperCase();

async function sha256(texto: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function digital(zip: JSZip): Promise<string> {
  const nomes = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort();
  let tudo = "";
  for (const n of nomes) tudo += n + (await zip.file(n)!.async("string"));
  return sha256(tudo);
}

const FORMAS: Record<TipoForma, string> = { retangulo: "rect", arredondado: "roundRect", elipse: "ellipse", seta: "rightArrow", linha: "line" };

const TRANSICAO: Record<Transicao, string> = {
  nenhuma: "",
  esmaecer: '<p:transition spd="med"><p:fade/></p:transition>',
  empurrar: '<p:transition spd="med"><p:push dir="u"/></p:transition>',
  cobrir: '<p:transition spd="med"><p:cover dir="l"/></p:transition>',
  zoom: '<p:transition spd="med"><p:zoom/></p:transition>',
};

/** <p:timing> com uma entrada por clique, na ordem dos elementos. */
export function timingXml(passos: { spid: number; tipo: string }[]): string {
  if (!passos.length) return "";
  let id = 3;
  const alvo = (s: number) => `<p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl>`;
  const cliques = passos.map(({ spid, tipo }) => {
    const [externo, meio, efeito, mostrar] = [id++, id++, id++, id++];
    const visivel = `<p:set><p:cBhvr><p:cTn id="${mostrar}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${alvo(spid)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
    let extra = "";
    if (tipo !== "aparecer") extra += `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${id++}" dur="500"/>${alvo(spid)}</p:cBhvr></p:animEffect>`;
    if (tipo === "subir")
      extra += `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${id++}" dur="500" fill="hold"/>${alvo(spid)}<p:attrNameLst><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val><p:strVal val="#ppt_y+0.1"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="#ppt_y"/></p:val></p:tav></p:tavLst></p:anim>`;
    if (tipo === "zoom")
      extra += `<p:animScale><p:cBhvr><p:cTn id="${id++}" dur="500" fill="hold"/>${alvo(spid)}</p:cBhvr><p:from x="30000" y="30000"/><p:to x="100000" y="100000"/></p:animScale>`;
    const preset = { aparecer: 1, esmaecer: 10, subir: 42, zoom: 53 }[tipo] ?? 10;
    return `<p:par><p:cTn id="${externo}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${meio}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst><p:par><p:cTn id="${efeito}" presetID="${preset}" presetClass="entr" presetSubtype="0" fill="hold" nodeType="clickEffect"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${visivel}${extra}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par>`;
  });
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${cliques.join("")}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}

/** Põe transição e animações no XML do slide, na ordem que o formato pede. */
export function enxertar(xml: string, s: Slide): string {
  const ids = new Map<string, number>();
  for (const m of xml.matchAll(/<p:cNvPr id="(\d+)" name="os-([^"]+)"/g)) ids.set(m[2], Number(m[1]));
  const passos = s.elementos.filter((e) => e.animacao !== "nenhuma" && ids.has(e.id)).map((e) => ({ spid: ids.get(e.id)!, tipo: e.animacao }));
  const extra = TRANSICAO[s.transicao] + timingXml(passos);
  if (!extra) return xml;
  xml = xml.replace(/<p:transition[\s\S]*?<\/p:transition>|<p:transition[^>]*\/>/, "").replace(/<p:timing>[\s\S]*?<\/p:timing>/, "");
  if (xml.includes("</p:clrMapOvr>")) return xml.replace("</p:clrMapOvr>", "</p:clrMapOvr>" + extra);
  if (xml.includes("<p:extLst>")) return xml.replace(/<p:extLst>(?![\s\S]*<p:extLst>)/, extra + "<p:extLst>");
  return xml.replace("</p:sld>", extra + "</p:sld>");
}

export async function paraPptx(a: Apresentacao): Promise<Uint8Array> {
  const t = tema(a.tema);
  const p = new PptxGenJS();
  p.layout = "LAYOUT_16x9"; // 10 × 5,625 pol = 960 × 540
  p.author = "Open Slides";
  p.title = tituloDe(a) || "Apresentação";
  for (const s of a.slides) {
    const sl = p.addSlide();
    sl.background = { color: hex(s.fundo ?? t.fundo) };
    for (const e of s.elementos) {
      const pos = { x: e.x * POL, y: e.y * POL, w: Math.max(e.w, 1) * POL, h: Math.max(e.h, 0) * POL, objectName: `os-${e.id}`, rotate: e.giro || undefined };
      if (e.tipo === "texto") {
        if (!e.texto.trim()) continue; // caixa vazia do layout só aparece na edição
        const linhas = pedacos(e.texto, e.trechos);
        sl.addText(
          linhas.flatMap((l, i) => {
            const partes = l.length ? l : [{ t: "", m: {} as Marca }];
            const marcador = e.estilo.marcadores && l.some((x) => !!x.t.trim()) ? { indent: 18 } : false;
            return partes.map((x, j) => ({
              text: x.t,
              options: {
                breakLine: j === partes.length - 1 && i < linhas.length - 1,
                ...(j === 0 ? { bullet: marcador } : {}),
                ...(x.m.negrito !== undefined ? { bold: x.m.negrito } : {}),
                ...(x.m.italico !== undefined ? { italic: x.m.italico } : {}),
                ...(x.m.sublinhado !== undefined ? { underline: { style: x.m.sublinhado ? "sng" : "none" } } : {}),
                ...(x.m.cor ? { color: hex(x.m.cor) } : {}),
              },
            }));
          }) as any,
          {
            ...pos, margin: 5, fontFace: fonteTexto(e, t), fontSize: e.estilo.tamanho, color: hex(corTexto(e, t)),
            bold: e.estilo.negrito, italic: e.estilo.italico, underline: e.estilo.sublinhado ? { style: "sng" } : undefined,
            align: ({ esquerda: "left", centro: "center", direita: "right" } as const)[e.estilo.alinhar],
            valign: ({ topo: "top", meio: "middle", base: "bottom" } as const)[e.estilo.vertical],
            fill: e.fundo ? { color: hex(e.fundo) } : undefined,
          },
        );
      } else if (e.tipo === "imagem") {
        sl.addImage({ data: e.src, ...pos });
      } else if (e.tipo === "tabela") {
        const borda = { type: "solid", pt: 0.75, color: hex(t.texto) };
        sl.addTable(
          e.celulas.map((linha, l) => linha.map((c) => ({ text: c, options: e.cabecalho && l === 0 ? { bold: true, fill: { color: hex(t.destaque) }, color: hex(t.fundo) } : {} }))) as any,
          { x: pos.x, y: pos.y, w: pos.w, h: pos.h, objectName: pos.objectName, fontFace: t.corpo, fontSize: e.tamanho, color: hex(t.texto), border: [borda, borda, borda, borda], margin: 4, valign: "middle" } as any,
        );
      } else {
        sl.addShape(FORMAS[e.forma] as any, {
          ...pos,
          fill: e.preenchimento && e.forma !== "linha" ? { color: hex(e.preenchimento) } : undefined,
          line: e.borda ? { color: hex(e.borda), width: e.espessura * 0.75 } : undefined,
          rectRadius: e.forma === "arredondado" ? 0.12 : undefined,
        });
      }
    }
    if (s.notas.trim()) sl.addNotes(s.notas);
  }
  const base = (await p.write({ outputType: "uint8array" })) as Uint8Array;
  const zip = await JSZip.loadAsync(base);
  for (let i = 0; i < a.slides.length; i++) {
    const nome = `ppt/slides/slide${i + 1}.xml`;
    const xml = await zip.file(nome)?.async("string");
    if (xml) zip.file(nome, enxertar(xml, a.slides[i]));
  }
  zip.file(PARTE_FIEL, JSON.stringify({ versao: 1, hash: await digital(zip), apresentacao: a }));
  const tipos = await zip.file("[Content_Types].xml")!.async("string");
  if (!tipos.includes('Extension="json"')) zip.file("[Content_Types].xml", tipos.replace(/(<Types[^>]*>)/, '$1<Default Extension="json" ContentType="application/json"/>'));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

// ---------- ler ----------

type Caixa = { x: number; y: number; w: number; h: number; giro?: number };
type Contexto = { zip: JSZip; cores: Record<string, string>; k: number; dx: number; dy: number; avisos: Set<string> };

const filhos = (el: Element | null | undefined, nome: string): Element[] => (el ? [...el.children].filter((c) => c.tagName === nome) : []);
const filho = (el: Element | null | undefined, nome: string): Element | null => filhos(el, nome)[0] ?? null;
const desce = (el: Element | null | undefined, ...caminho: string[]): Element | null => caminho.reduce<Element | null>((e, n) => filho(e, n), el ?? null);
const xmlDe = (texto: string) => new DOMParser().parseFromString(texto, "application/xml");

function caminhoRel(base: string, alvo: string): string {
  if (alvo.startsWith("/")) return alvo.slice(1);
  const partes = base.split("/").slice(0, -1);
  for (const p of alvo.split("/")) p === ".." ? partes.pop() : p !== "." && partes.push(p);
  return partes.join("/");
}

async function rels(zip: JSZip, arquivo: string): Promise<Map<string, { alvo: string; tipo: string }>> {
  const nome = arquivo.replace(/([^/]+)$/, "_rels/$1.rels");
  const texto = await zip.file(nome)?.async("string");
  const m = new Map<string, { alvo: string; tipo: string }>();
  if (!texto) return m;
  for (const r of [...xmlDe(texto).getElementsByTagName("Relationship")])
    m.set(r.getAttribute("Id") ?? "", { alvo: caminhoRel(arquivo, r.getAttribute("Target") ?? ""), tipo: r.getAttribute("Type") ?? "" });
  return m;
}

/** Cor de um preenchimento (srgbClr, schemeClr ou sysClr). */
function cor(el: Element | null, ctx: Contexto): string | null {
  const solido = el?.tagName === "a:solidFill" ? el : filho(el, "a:solidFill");
  if (!solido) return null;
  const c = solido.children[0];
  if (!c) return null;
  if (c.tagName === "a:srgbClr") return "#" + (c.getAttribute("val") ?? "000000").toLowerCase();
  if (c.tagName === "a:sysClr") return "#" + (c.getAttribute("lastClr") ?? "000000").toLowerCase();
  if (c.tagName === "a:schemeClr") {
    const v = c.getAttribute("val") ?? "";
    const nome = ({ tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" } as Record<string, string>)[v] ?? v;
    return ctx.cores[nome] ?? null;
  }
  return null;
}

function caixaDe(xfrm: Element | null, ctx: Contexto): Caixa | null {
  const off = filho(xfrm, "a:off"), ext = filho(xfrm, "a:ext");
  if (!off || !ext) return null;
  const n = (e: Element, a: string) => Number(e.getAttribute(a) ?? 0);
  const rot = Number(xfrm?.getAttribute("rot") ?? 0) / 60000;
  return { x: n(off, "x") / EMU * ctx.k + ctx.dx, y: n(off, "y") / EMU * ctx.k + ctx.dy, w: n(ext, "cx") / EMU * ctx.k, h: n(ext, "cy") / EMU * ctx.k, ...(rot ? { giro: Math.round(rot * 10) / 10 } : {}) };
}

type Ph = { tipo: string; idx: string; caixa: Caixa | null };
function placeholders(doc: Document | null, ctx: Contexto): Ph[] {
  if (!doc) return [];
  return [...doc.getElementsByTagName("p:sp")].map((sp) => {
    const ph = desce(sp, "p:nvSpPr", "p:nvPr", "p:ph");
    return ph ? { tipo: ph.getAttribute("type") ?? "body", idx: ph.getAttribute("idx") ?? "", caixa: caixaDe(desce(sp, "p:spPr", "a:xfrm"), ctx) } : null;
  }).filter((x): x is Ph => !!x);
}

function papelDe(tipo: string | null): Papel {
  if (tipo === "title" || tipo === "ctrTitle") return "titulo";
  if (tipo === "subTitle") return "subtitulo";
  if (tipo === "body" || tipo === "obj") return "corpo";
  return "livre";
}

function fonteDe(nome: string | null): Fonte | null {
  if (!nome) return null;
  if (/mono|courier|consol/i.test(nome)) return "Roboto Mono";
  if (/serif|times|georgia|garamond|cambria|book/i.test(nome) && !/sans/i.test(nome)) return "Roboto Serif";
  return null;
}

function textoDe(sp: Element, papel: Papel, caixa: Caixa, ctx: Contexto): Texto | null {
  const corpo = filho(sp, "p:txBody");
  if (!corpo) return null;
  const ps = filhos(corpo, "a:p");
  const linhas: string[] = [];
  const runs: { de: number; ate: number; rpr: Element | null }[] = [];
  let pos = 0;
  let primeiro: Element | null = null, algn: string | null = null, marcadores = papel === "corpo", temMarca = false, semMarca = false;
  for (const p of ps) {
    let l = "";
    for (const c of [...p.children]) {
      if (c.tagName === "a:r" || c.tagName === "a:fld") {
        const tx = filho(c, "a:t")?.textContent ?? "";
        if (tx) runs.push({ de: pos + l.length, ate: pos + l.length + tx.length, rpr: filho(c, "a:rPr") });
        l += tx;
        primeiro ??= filho(c, "a:rPr");
      } else if (c.tagName === "a:br") l += "\n";
    }
    pos += l.length + 1;
    const ppr = filho(p, "a:pPr");
    algn ??= ppr?.getAttribute("algn") ?? null;
    if (filho(ppr, "a:buChar") || filho(ppr, "a:buAutoNum")) temMarca = true;
    if (filho(ppr, "a:buNone")) semMarca = true;
    linhas.push(l);
  }
  const texto = linhas.join("\n").replace(/\n+$/, "");
  if (!texto.trim()) return null;
  marcadores = temMarca || (marcadores && !semMarca);
  const sz = Number(primeiro?.getAttribute("sz") ?? 0) / 100;
  const ancora = desce(corpo, "a:bodyPr")?.getAttribute("anchor");
  const e = caixaTexto(papel === "livre" ? "livre" : papel, caixa.x, caixa.y, caixa.w, caixa.h, texto, {
    tamanho: Math.round((sz || estiloPadrao(papel).tamanho) * ctx.k * 10) / 10 || 18,
    negrito: primeiro?.getAttribute("b") === "1" || (papel === "titulo" && primeiro?.getAttribute("b") !== "0"),
    italico: primeiro?.getAttribute("i") === "1",
    sublinhado: !!primeiro?.getAttribute("u") && primeiro.getAttribute("u") !== "none",
    cor: cor(primeiro, ctx),
    fonte: fonteDe(filho(primeiro, "a:latin")?.getAttribute("typeface") ?? null),
    alinhar: algn === "ctr" ? "centro" : algn === "r" ? "direita" : papel === "subtitulo" ? "centro" : "esquerda",
    vertical: ancora === "ctr" ? "meio" : ancora === "b" ? "base" : papel === "titulo" ? "meio" : "topo",
    marcadores,
  });
  // pedaços com formatação diferente da caixa
  const sim = (r: Element | null, a: string) => { const v = r?.getAttribute(a); return v == null ? undefined : a === "u" ? v !== "none" : v === "1" || v === "true"; };
  const tr: Trecho[] = [];
  for (const r of runs) {
    if (r.ate > texto.length) continue;
    const m: Trecho = { de: r.de, ate: r.ate };
    const b = sim(r.rpr, "b"), i = sim(r.rpr, "i"), u = sim(r.rpr, "u"), c = cor(r.rpr, ctx);
    if (b !== undefined && b !== e.estilo.negrito) m.negrito = b;
    if (i !== undefined && i !== e.estilo.italico) m.italico = i;
    if (u !== undefined && u !== e.estilo.sublinhado) m.sublinhado = u;
    if (c && c !== e.estilo.cor) m.cor = c;
    if (Object.keys(m).length > 2) tr.push(m);
  }
  const juntos = juntar(porLetra(texto.length, tr));
  if (juntos.length) e.trechos = juntos;
  return e;
}

const TIPO_FORMA: Record<string, TipoForma> = { rect: "retangulo", roundRect: "arredondado", ellipse: "elipse", rightArrow: "seta", line: "linha", straightConnector1: "linha" };
const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml", webp: "image/webp", bmp: "image/bmp" };

async function elementosDe(arvore: Element, arquivo: string, r: Map<string, { alvo: string; tipo: string }>, layout: Ph[], mestre: Ph[], ctx: Contexto, conv: (c: Caixa) => Caixa): Promise<Elemento[]> {
  const out: Elemento[] = [];
  for (const el of [...arvore.children]) {
    if (el.tagName === "p:grpSp") {
      const x = desce(el, "p:grpSpPr", "a:xfrm");
      const off = filho(x, "a:off"), ext = filho(x, "a:ext"), chOff = filho(x, "a:chOff"), chExt = filho(x, "a:chExt");
      let sub = conv;
      if (off && ext && chOff && chExt) {
        const n = (e: Element, a: string) => Number(e.getAttribute(a) ?? 0) / EMU * ctx.k;
        const sx = n(ext, "cx") / (n(chExt, "cx") || 1), sy = n(ext, "cy") / (n(chExt, "cy") || 1);
        sub = (c) => conv({ ...c, x: n(off, "x") + (c.x - ctx.dx - n(chOff, "x")) * sx + ctx.dx, y: n(off, "y") + (c.y - ctx.dy - n(chOff, "y")) * sy + ctx.dy, w: c.w * sx, h: c.h * sy });
      }
      out.push(...(await elementosDe(el, arquivo, r, layout, mestre, ctx, sub)));
    } else if (el.tagName === "p:sp" || el.tagName === "p:cxnSp") {
      const ph = desce(el, el.tagName === "p:sp" ? "p:nvSpPr" : "p:nvCxnSpPr", "p:nvPr", "p:ph");
      const tipo = ph ? ph.getAttribute("type") ?? "body" : null;
      const idx = ph?.getAttribute("idx") ?? "";
      let caixa = caixaDe(desce(el, "p:spPr", "a:xfrm"), ctx);
      if (caixa) caixa = conv(caixa);
      if (!caixa && ph) {
        const tipoBusca = tipo === "ctrTitle" ? ["ctrTitle", "title"] : [tipo!];
        caixa = (idx && layout.find((p) => p.idx === idx)?.caixa) || layout.find((p) => tipoBusca.includes(p.tipo))?.caixa || mestre.find((p) => tipoBusca.includes(p.tipo) || (p.tipo === "title" && tipo === "ctrTitle"))?.caixa || null;
      }
      if (!caixa) continue;
      const spPr = filho(el, "p:spPr");
      const geom = filho(spPr, "a:prstGeom")?.getAttribute("prst") ?? (el.tagName === "p:cxnSp" ? "line" : null);
      const preench = cor(filho(spPr, "a:solidFill"), ctx);
      const borda = filho(spPr, "a:ln");
      const corBorda = cor(filho(borda, "a:solidFill"), ctx);
      if (!ph && geom && TIPO_FORMA[geom] && (preench || corBorda)) {
        out.push({ id: novoId(), tipo: "forma", forma: TIPO_FORMA[geom], ...caixa, preenchimento: preench, borda: corBorda, espessura: Math.max(1, Number(borda?.getAttribute("w") ?? 12700) / 9525), animacao: "nenhuma" });
      } else if (!ph && geom && !TIPO_FORMA[geom] && preench) ctx.avisos.add("algumas formas viraram retângulos");
      const t = textoDe(el, ph ? papelDe(tipo) : "livre", caixa, ctx);
      if (t) out.push(caixa.giro ? { ...t, giro: caixa.giro } : t);
    } else if (el.tagName === "p:pic") {
      const id = desce(el, "p:blipFill", "a:blip")?.getAttribute("r:embed") ?? "";
      const alvo = r.get(id)?.alvo;
      const caixa = caixaDe(desce(el, "p:spPr", "a:xfrm"), ctx);
      const ext = (alvo?.split(".").pop() ?? "").toLowerCase();
      if (!alvo || !caixa) continue;
      if (!MIME[ext]) { ctx.avisos.add("imagens em formatos antigos (.emf/.wmf) ficaram de fora"); continue; }
      const b64 = await ctx.zip.file(alvo)?.async("base64");
      if (b64) out.push({ id: novoId(), tipo: "imagem", src: `data:${MIME[ext]};base64,${b64}`, ...conv(caixa), animacao: "nenhuma" });
    } else if (el.tagName === "p:graphicFrame") {
      const tbl = el.getElementsByTagName("a:tbl")[0];
      const caixa = caixaDe(filho(el, "p:xfrm"), ctx);
      if (!tbl || !caixa) { ctx.avisos.add("gráficos de outros programas ficaram de fora"); continue; }
      const linhas = filhos(tbl, "a:tr").map((tr) => filhos(tr, "a:tc").map((tc) => filhos(filho(tc, "a:txBody"), "a:p").map((p) => [...p.getElementsByTagName("a:t")].map((x) => x.textContent ?? "").join("")).join("\n")));
      if (!linhas.length || !linhas[0].length) continue;
      const largura = Math.max(...linhas.map((l) => l.length));
      const sz = Number(tbl.getElementsByTagName("a:rPr")[0]?.getAttribute("sz") ?? 1600) / 100;
      const pr = filho(tbl, "a:tblPr");
      out.push({ id: novoId(), tipo: "tabela", ...conv(caixa), celulas: linhas.map((l) => [...l, ...Array(largura - l.length).fill("")]), cabecalho: pr?.getAttribute("firstRow") === "1", tamanho: Math.round(sz * ctx.k) || 14, animacao: "nenhuma" });
    }
  }
  return out;
}

function layoutDe(elementos: Elemento[]): Layout {
  const papeis = elementos.filter((e): e is Texto => e.tipo === "texto").map((e) => e.papel);
  const corpos = papeis.filter((p) => p === "corpo").length;
  if (papeis.includes("subtitulo")) return "titulo";
  if (papeis.includes("titulo") && corpos >= 2) return "duas";
  if (papeis.includes("titulo") && corpos === 1) return "conteudo";
  if (papeis.includes("titulo")) return "so-titulo";
  return "branco";
}

/** Lê um .pptx: a cópia exata se ninguém mexeu; senão converte o que dá. */
export async function dePptx(bytes: Uint8Array): Promise<{ apresentacao: Apresentacao; fiel: boolean; avisos: string[] }> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(bytes); } catch { throw new Error("esse arquivo não é uma apresentação .pptx"); }
  const pres = await zip.file("ppt/presentation.xml")?.async("string");
  if (!pres) throw new Error("esse arquivo não é uma apresentação .pptx");
  const fiel = zip.file(PARTE_FIEL);
  if (fiel) {
    try {
      const j = JSON.parse(await fiel.async("string"));
      if (j?.apresentacao?.slides && j.hash === (await digital(zip))) return { apresentacao: j.apresentacao, fiel: true, avisos: [] };
    } catch { /* converte */ }
  }
  const dp = xmlDe(pres);
  const sz = dp.getElementsByTagName("p:sldSz")[0];
  const cx = Number(sz?.getAttribute("cx") ?? 12192000) / EMU, cy = Number(sz?.getAttribute("cy") ?? 6858000) / EMU;
  const k = Math.min(LARGURA / cx, ALTURA / cy);
  const ctx: Contexto = { zip, cores: {}, k, dx: (LARGURA - cx * k) / 2, dy: (ALTURA - cy * k) / 2, avisos: new Set() };
  const rp = await rels(zip, "ppt/presentation.xml");
  const temaArq = [...rp.values()].find((r) => r.tipo.endsWith("/theme"))?.alvo;
  const temaXml = temaArq ? await zip.file(temaArq)?.async("string") : null;
  if (temaXml) {
    const esquema = xmlDe(temaXml).getElementsByTagName("a:clrScheme")[0];
    for (const c of [...(esquema?.children ?? [])]) {
      const v = c.children[0];
      const val = v?.tagName === "a:sysClr" ? v.getAttribute("lastClr") : v?.getAttribute("val");
      if (val) ctx.cores[c.tagName.replace("a:", "")] = "#" + val.toLowerCase();
    }
  }
  const ids = [...dp.getElementsByTagName("p:sldId")].map((s) => s.getAttribute("r:id") ?? "");
  const slides: Slide[] = [];
  const cache = new Map<string, Document | null>();
  const abrir = async (arq: string | undefined) => {
    if (!arq) return null;
    if (!cache.has(arq)) { const t = await zip.file(arq)?.async("string"); cache.set(arq, t ? xmlDe(t) : null); }
    return cache.get(arq)!;
  };
  const fundoDe = (doc: Document | null) => cor(desce(doc?.getElementsByTagName("p:bg")[0], "p:bgPr"), ctx);
  for (const rid of ids) {
    const arq = rp.get(rid)?.alvo;
    const doc = await abrir(arq);
    if (!arq || !doc) continue;
    const r = await rels(zip, arq);
    const arqLayout = [...r.values()].find((x) => x.tipo.endsWith("/slideLayout"))?.alvo;
    const docLayout = await abrir(arqLayout);
    const arqMestre = arqLayout ? [...(await rels(zip, arqLayout)).values()].find((x) => x.tipo.endsWith("/slideMaster"))?.alvo : undefined;
    const docMestre = await abrir(arqMestre);
    const arvore = doc.getElementsByTagName("p:spTree")[0];
    const elementos = arvore ? await elementosDe(arvore, arq, r, placeholders(docLayout, ctx), placeholders(docMestre, ctx), ctx, (c) => c) : [];
    let notas = "";
    const arqNotas = [...r.values()].find((x) => x.tipo.endsWith("/notesSlide"))?.alvo;
    const docNotas = await abrir(arqNotas);
    if (docNotas) {
      for (const sp of [...docNotas.getElementsByTagName("p:sp")]) {
        if (desce(sp, "p:nvSpPr", "p:nvPr", "p:ph")?.getAttribute("type") !== "body") continue;
        notas = filhos(filho(sp, "p:txBody"), "a:p").map((p) => [...p.getElementsByTagName("a:t")].map((t) => t.textContent).join("")).join("\n").trim();
      }
    }
    if (doc.getElementsByTagName("p:transition")[0]?.children.length) ctx.avisos.add("as transições de outros programas viraram Esmaecer");
    slides.push({
      id: novoId("s"), layout: layoutDe(elementos), notas, elementos,
      fundo: fundoDe(doc) ?? fundoDe(docLayout) ?? fundoDe(docMestre),
      transicao: doc.getElementsByTagName("p:transition")[0]?.children.length ? "esmaecer" : "nenhuma",
    });
  }
  if (!slides.length) throw new Error("não achei slides nesse arquivo");
  return { apresentacao: { versao: 1, tema: "claro", slides }, fiel: false, avisos: [...ctx.avisos] };
}