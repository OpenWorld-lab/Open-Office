/** Editor de texto das caixas: um contenteditable que vira texto + trechos (e volta). */
import { pedacos, juntar, type Marca, type Trecho } from "./modelo";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function cssMarca(m: Marca): string {
  const s: string[] = [];
  if (m.negrito !== undefined) s.push(`font-weight:${m.negrito ? 700 : 400}`);
  if (m.italico !== undefined) s.push(`font-style:${m.italico ? "italic" : "normal"}`);
  if (m.sublinhado !== undefined) s.push(`text-decoration:${m.sublinhado ? "underline" : "none"}`);
  if (m.cor) s.push(`color:${m.cor}`);
  return s.join(";");
}

/** HTML do editor: uma div por linha, um span por pedaço marcado. */
export function htmlEditor(texto: string, trechos: Trecho[] | undefined, marcadores: boolean): string {
  return pedacos(texto, trechos).map((l) => {
    const dentro = l.map((p) => (Object.keys(p.m).length ? `<span data-m='${esc(JSON.stringify(p.m))}' style="${cssMarca(p.m)}">${esc(p.t)}</span>` : esc(p.t))).join("");
    const marca = marcadores && l.some((p) => p.t.trim()) ? " marcador" : "";
    return `<div class="linha${marca}">${dentro || "<br>"}</div>`;
  }).join("");
}

const BLOCO = new Set(["DIV", "P", "LI"]);
const hex = (c: string) => { const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c); return m ? "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("") : c; };

/** Marca de um nó de texto: junta o que os elementos em volta dizem (o mais de dentro ganha). */
function marcaDe(no: Node, raiz: HTMLElement): Marca {
  const cadeia: HTMLElement[] = [];
  for (let p = no.parentElement; p && p !== raiz; p = p.parentElement) cadeia.unshift(p);
  const m: Marca = {};
  for (const el of cadeia) {
    if (el.tagName === "B" || el.tagName === "STRONG") m.negrito = true;
    if (el.tagName === "I" || el.tagName === "EM") m.italico = true;
    if (el.tagName === "U") m.sublinhado = true;
    const d = el.dataset.m;
    if (d) { try { Object.assign(m, JSON.parse(d)); } catch { /* ignora */ } }
    const s = el.style;
    if (s.fontWeight) m.negrito = s.fontWeight === "bold" || Number(s.fontWeight) >= 600;
    if (s.fontStyle) m.italico = s.fontStyle === "italic";
    if (s.textDecorationLine || s.textDecoration) m.sublinhado = (s.textDecorationLine || s.textDecoration).includes("underline");
    if (s.color) m.cor = hex(s.color);
  }
  return m;
}

type Mapa = { texto: string; letras: Marca[]; nos: { no: Node; de: number }[]; inicio: Map<Node, number>; fim: Map<Node, number> };

/** Lê o editor: texto, marca de cada letra e onde cada nó começa (para achar a seleção). */
function mapear(raiz: HTMLElement): Mapa {
  const r: Mapa = { texto: "", letras: [], nos: [], inicio: new Map(), fim: new Map() };
  let primeira = true;
  const novaLinha = () => { if (!primeira) { r.texto += "\n"; r.letras.push({}); } primeira = false; };
  const coletar = (n: Node, ultimoDoBloco: boolean) => {
    r.inicio.set(n, r.texto.length);
    if (n.nodeType === Node.TEXT_NODE) {
      const t = (n.textContent ?? "").replace(/\u00a0/g, " ").replace(/\n/g, " ");
      if (t) { r.nos.push({ no: n, de: r.texto.length }); const m = marcaDe(n, raiz); r.texto += t; for (const _ of t) r.letras.push(m); }
    } else if ((n as HTMLElement).tagName === "BR") {
      if (!ultimoDoBloco) { r.texto += "\n"; r.letras.push({}); }
    } else {
      const filhos = [...n.childNodes];
      filhos.forEach((f, i) => coletar(f, ultimoDoBloco && i === filhos.length - 1));
    }
    r.fim.set(n, r.texto.length);
  };
  let solta = false;
  r.inicio.set(raiz, 0);
  for (const n of [...raiz.childNodes]) {
    const tag = (n as HTMLElement).tagName;
    if (tag && BLOCO.has(tag)) { novaLinha(); solta = false; coletar(n, true); }
    else if (tag === "BR") { if (!solta) novaLinha(); solta = false; r.inicio.set(n, r.texto.length); r.fim.set(n, r.texto.length); }
    else { if (!solta) { novaLinha(); solta = true; } coletar(n, false); }
  }
  r.fim.set(raiz, r.texto.length);
  return r;
}

export function lerEditor(raiz: HTMLElement): { texto: string; trechos: Trecho[] } {
  const m = mapear(raiz);
  return { texto: m.texto, trechos: juntar(m.letras) };
}

/** Seleção atual dentro do editor, em posições de letra. */
export function selecaoEm(raiz: HTMLElement): [number, number] | null {
  const s = getSelection();
  if (!s || !s.rangeCount) return null;
  const rg = s.getRangeAt(0);
  if (!raiz.contains(rg.startContainer) || !raiz.contains(rg.endContainer)) return null;
  const m = mapear(raiz);
  const pos = (no: Node, off: number): number => {
    if (no.nodeType === Node.TEXT_NODE) return (m.inicio.get(no) ?? 0) + Math.min(off, (no.textContent ?? "").length);
    const filhos = no.childNodes;
    if (off < filhos.length) return m.inicio.get(filhos[off]) ?? m.inicio.get(no) ?? 0;
    return m.fim.get(no) ?? m.texto.length;
  };
  const a = pos(rg.startContainer, rg.startOffset), b = pos(rg.endContainer, rg.endOffset);
  return [Math.min(a, b), Math.max(a, b)];
}

/** Põe a seleção de volta nas posições de letra. */
export function selecionar(raiz: HTMLElement, de: number, ate: number) {
  const m = mapear(raiz);
  const ponto = (p: number): [Node, number] => {
    for (const { no, de: d } of m.nos) { const n = (no.textContent ?? "").length; if (p >= d && p <= d + n) return [no, p - d]; }
    // linha vazia: o começo do bloco que está nessa posição
    for (const n of raiz.childNodes) if ((m.inicio.get(n) ?? -1) === p) return [n, 0];
    return [raiz, raiz.childNodes.length];
  };
  const [a, ao] = ponto(de), [b, bo] = ponto(ate);
  const rg = document.createRange();
  rg.setStart(a, ao);
  rg.setEnd(b, bo);
  const s = getSelection();
  s?.removeAllRanges();
  s?.addRange(rg);
}