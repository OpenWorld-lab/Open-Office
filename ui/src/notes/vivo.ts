// Prévia ao vivo: a marcação do Markdown some fora da linha onde está o cursor (specs/007).
import { syntaxTree } from "@codemirror/language";
import { EditorState, Range, StateEffect, StateField } from "@codemirror/state";
import { Decoration, DecorationSet, EditorView, WidgetType } from "@codemirror/view";
import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: false });

class Caixa extends WidgetType {
  constructor(readonly marcada: boolean, readonly pos: number) { super(); }
  eq(o: Caixa) { return o.marcada === this.marcada && o.pos === this.pos; }
  toDOM(view: EditorView) {
    const el = document.createElement("input");
    el.type = "checkbox";
    el.className = "cm-caixa";
    el.checked = this.marcada;
    el.setAttribute("aria-label", this.marcada ? "Desmarcar item" : "Marcar item");
    el.addEventListener("mousedown", (e) => {
      e.preventDefault();
      view.dispatch({ changes: { from: this.pos, to: this.pos + 3, insert: this.marcada ? "[ ]" : "[x]" } });
    });
    return el;
  }
  ignoreEvent() { return false; }
}

class Imagem extends WidgetType {
  constructor(readonly src: string, readonly alt: string) { super(); }
  eq(o: Imagem) { return o.src === this.src && o.alt === this.alt; }
  toDOM() {
    const el = document.createElement("img");
    el.className = "cm-imagem";
    el.src = this.src;
    el.alt = this.alt;
    return el;
  }
}

class Tabela extends WidgetType {
  constructor(readonly fonte: string) { super(); }
  eq(o: Tabela) { return o.fonte === this.fonte; }
  toDOM() {
    const el = document.createElement("div");
    el.className = "cm-tabela";
    el.innerHTML = md.render(this.fonte); // markdown-it com html desligado: o texto é escapado
    return el;
  }
}

class Bolinha extends WidgetType {
  eq() { return true; }
  toDOM() {
    const el = document.createElement("span");
    el.className = "cm-bolinha";
    el.textContent = "•";
    return el;
  }
}

// A marcação só aparece na linha ativa enquanto o editor tem o foco.
const mudouFoco = StateEffect.define<boolean>();
const foco = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => tr.effects.reduce((a, e) => (e.is(mudouFoco) ? e.value : a), v),
});

const esconder = Decoration.replace({});
const marca = (classe: string) => Decoration.mark({ class: classe });
const linha = (classe: string) => Decoration.line({ class: classe });

function ativo(state: EditorState, de: number, ate: number): boolean {
  if (!state.field(foco, false)) return false;
  const l1 = state.doc.lineAt(de).from;
  const l2 = state.doc.lineAt(ate).to;
  return state.selection.ranges.some((r) => r.to >= l1 && r.from <= l2);
}

function decorar(state: EditorState, resolver: (src: string) => string): DecorationSet {
  const ds: Range<Decoration>[] = [];
  const doc = state.doc;
  const linhas = (de: number, ate: number, classe: string) => {
    for (let n = doc.lineAt(de).number; n <= doc.lineAt(ate).number; n++) ds.push(linha(classe).range(doc.line(n).from));
  };

  syntaxTree(state).iterate({
    enter: (no) => {
      const { from, to, name } = no;
      const aqui = ativo(state, from, to);
      const h = /^ATXHeading(\d)$/.exec(name);
      if (h) {
        ds.push(linha(`cm-h cm-h${h[1]}`).range(doc.lineAt(from).from));
        return;
      }
      switch (name) {
        case "HeaderMark": {
          if (aqui) break;
          const fim = doc.sliceString(to, to + 1) === " " ? to + 1 : to;
          if (no.node.parent?.name.startsWith("ATXHeading")) ds.push(esconder.range(from, fim));
          break;
        }
        case "StrongEmphasis": ds.push(marca("cm-forte").range(from, to)); break;
        case "Emphasis": ds.push(marca("cm-italico").range(from, to)); break;
        case "Strikethrough": ds.push(marca("cm-riscado").range(from, to)); break;
        case "InlineCode": ds.push(marca("cm-codigo").range(from, to)); break;
        case "EmphasisMark":
        case "StrikethroughMark":
          if (!aqui) ds.push(esconder.range(from, to));
          break;
        case "CodeMark":
          if (!aqui && no.node.parent?.name === "InlineCode") ds.push(esconder.range(from, to));
          break;
        case "FencedCode":
        case "CodeBlock":
          linhas(from, to, "cm-bloco-codigo");
          return false;
        case "Blockquote":
          linhas(from, to, "cm-citacao");
          break;
        case "QuoteMark":
          if (!aqui) ds.push(esconder.range(from, doc.sliceString(to, to + 1) === " " ? to + 1 : to));
          break;
        case "ListMark": {
          if (aqui || no.node.parent?.parent?.name !== "BulletList") break;
          const fim = doc.sliceString(to, to + 1) === " " ? to + 1 : to;
          const tarefa = no.node.nextSibling?.name === "Task";
          ds.push((tarefa ? esconder : Decoration.replace({ widget: new Bolinha() })).range(from, tarefa ? fim : to));
          break;
        }
        case "HorizontalRule":
          if (!aqui) ds.push(linha("cm-regua").range(doc.lineAt(from).from));
          break;
        case "TaskMarker": {
          const dentro = state.selection.ranges.some((r) => r.from > from && r.from < to);
          if (!dentro) ds.push(Decoration.replace({ widget: new Caixa(/x/i.test(doc.sliceString(from, to)), from) }).range(from, to));
          if (/x/i.test(doc.sliceString(from, to))) ds.push(marca("cm-feito").range(to, doc.lineAt(to).to));
          break;
        }
        case "Link": {
          if (aqui) break;
          const texto = no.node.getChild("LinkMark");
          const url = no.node.getChild("URL");
          if (!texto || !url) break;
          const marcas = no.node.getChildren("LinkMark");
          const fimTexto = marcas[1]?.from ?? to;
          ds.push(esconder.range(from, from + 1));
          ds.push(marca("cm-link").range(from + 1, fimTexto));
          ds.push(esconder.range(fimTexto, to));
          return false;
        }
        case "Image": {
          if (aqui) break;
          const url = no.node.getChild("URL");
          if (!url) break;
          const src = doc.sliceString(url.from, url.to);
          const marcas = no.node.getChildren("LinkMark");
          const alt = marcas.length > 1 ? doc.sliceString(marcas[0].to, marcas[1].from) : "";
          ds.push(Decoration.replace({ widget: new Imagem(resolver(src), alt) }).range(from, to));
          return false;
        }
        case "Table": {
          if (aqui) break;
          ds.push(Decoration.replace({ widget: new Tabela(doc.sliceString(from, to)), block: true }).range(from, to));
          return false;
        }
      }
    },
  });
  return Decoration.set(ds, true);
}

/** Extensão da prévia ao vivo. `resolver` transforma `anexos/x.png` no endereço da imagem. */
export function previaAoVivo(resolver: (src: string) => string) {
  const deco = StateField.define<DecorationSet>({
    create: (s) => decorar(s, resolver),
    update: (d, tr) =>
      tr.docChanged || tr.selection || tr.effects.some((e) => e.is(mudouFoco)) || syntaxTree(tr.state) !== syntaxTree(tr.startState)
        ? decorar(tr.state, resolver)
        : d,
    provide: (f) => EditorView.decorations.from(f),
  });
  return [foco, deco, EditorView.focusChangeEffect.of((_, focado) => mudouFoco.of(focado))];
}