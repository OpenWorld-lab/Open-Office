/** Localizar e substituir: acha o termo dentro de cada parágrafo (mesmo atravessando negrito, links…) e marca os achados. */
import type { Editor } from "@tiptap/core";
import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export type Achado = { from: number; to: number };
type Estado = { termo: string; maiusc: boolean; achados: Achado[]; atual: number };
export const chaveBusca = new PluginKey<Estado>("busca");

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Todos os lugares do termo no documento. Sem "diferenciar maiúsculas", ignora maiúsculas e acentos. */
export function acharTodos(doc: PMNode, termo: string, maiusc: boolean): Achado[] {
  if (!termo) return [];
  const out: Achado[] = [];
  const alvo = maiusc ? termo : semAcento(termo.toLowerCase());
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true;
    let texto = "";
    const mapa: number[] = [];
    no.forEach((filho, off) => {
      const inicio = pos + 1 + off;
      if (filho.isText) { const t = filho.text ?? ""; for (let i = 0; i < t.length; i++) { texto += t[i]; mapa.push(inicio + i); } }
      else { texto += "\ufffc"; mapa.push(inicio); }
    });
    // as letras sem acento têm o mesmo tamanho (NFD + tirar as marcas devolve uma letra por letra, nos textos comuns)
    const comparar = maiusc ? texto : [...texto].map((ch) => semAcento(ch.toLowerCase()) || ch).join("");
    if (comparar.length !== texto.length) return false;
    let i = comparar.indexOf(alvo);
    while (i >= 0) {
      out.push({ from: mapa[i], to: mapa[i + alvo.length - 1] + 1 });
      i = comparar.indexOf(alvo, i + Math.max(1, alvo.length));
    }
    return false;
  });
  return out;
}

export const Busca = Extension.create({
  name: "busca",
  addProseMirrorPlugins() {
    return [new Plugin<Estado>({
      key: chaveBusca,
      state: {
        init: () => ({ termo: "", maiusc: false, achados: [], atual: 0 }),
        apply(tr, v) {
          const meta = tr.getMeta(chaveBusca) as Partial<Estado> | undefined;
          if (!meta && !tr.docChanged) return v;
          const n = { ...v, ...meta };
          n.achados = acharTodos(tr.doc, n.termo, n.maiusc);
          n.atual = Math.min(Math.max(0, n.atual), Math.max(0, n.achados.length - 1));
          return n;
        },
      },
      props: {
        decorations(state) {
          const s = chaveBusca.getState(state);
          if (!s?.achados.length) return DecorationSet.empty;
          return DecorationSet.create(state.doc, s.achados.map((a, i) => Decoration.inline(a.from, a.to, { class: i === s.atual ? "achado atual" : "achado" })));
        },
      },
    })];
  },
});

export const estadoBusca = (ed: Editor): Estado => chaveBusca.getState(ed.state) ?? { termo: "", maiusc: false, achados: [], atual: 0 };

export function buscar(ed: Editor, termo: string, maiusc: boolean) {
  // começa no achado mais perto do cursor
  const achados = acharTodos(ed.state.doc, termo, maiusc);
  const cur = ed.state.selection.from;
  const atual = Math.max(0, achados.findIndex((a) => a.to >= cur));
  ed.view.dispatch(ed.state.tr.setMeta(chaveBusca, { termo, maiusc, atual }));
}

function mostrar(ed: Editor, a: Achado | undefined) {
  if (!a) return;
  const tr = ed.state.tr.setSelection(TextSelection.create(ed.state.doc, a.from, a.to)).scrollIntoView();
  ed.view.dispatch(tr);
  ed.view.domAtPos(a.from).node.parentElement?.scrollIntoView({ block: "center" });
}

export function irPara(ed: Editor, passo: 1 | -1) {
  const s = estadoBusca(ed);
  if (!s.achados.length) return;
  const atual = (s.atual + passo + s.achados.length) % s.achados.length;
  ed.view.dispatch(ed.state.tr.setMeta(chaveBusca, { atual }));
  mostrar(ed, s.achados[atual]);
}

export function substituir(ed: Editor, por: string) {
  const s = estadoBusca(ed);
  const a = s.achados[s.atual];
  if (!a) return;
  const tr = ed.state.tr;
  por ? tr.insertText(por, a.from, a.to) : tr.delete(a.from, a.to);
  ed.view.dispatch(tr.setMeta(chaveBusca, { atual: s.atual }));
  mostrar(ed, estadoBusca(ed).achados[estadoBusca(ed).atual]);
}

/** Troca todos de uma vez (um Ctrl+Z desfaz tudo). Devolve quantos trocou. */
export function substituirTudo(ed: Editor, por: string): number {
  const s = estadoBusca(ed);
  if (!s.achados.length) return 0;
  const tr = ed.state.tr;
  for (const a of [...s.achados].reverse()) por ? tr.insertText(por, a.from, a.to) : tr.delete(a.from, a.to);
  ed.view.dispatch(tr);
  return s.achados.length;
}