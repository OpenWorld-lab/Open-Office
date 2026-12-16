// O editor do Open Word: TipTap + folha A4 com quebra de página (specs/013).
import { Editor, Extension, Mark, Node } from "@tiptap/core";
import { titulosDe, type No } from "./converter";
import StarterKit from "@tiptap/starter-kit";
import Document from "@tiptap/extension-document";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Placeholder from "@tiptap/extension-placeholder";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { paginar, type Bloco } from "./pagina";
import { Busca } from "./busca";

/** Quebra de página manual (Ctrl+Enter). */
export const QuebraPagina = Node.create({
  name: "quebraPagina",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-quebra]" }],
  renderHTML: () => ["div", { "data-quebra": "", class: "quebra-pagina" }],
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.chain().insertContent({ type: "quebraPagina" }).focus().run() };
  },
});

/** Sumário: lista os títulos do documento e se atualiza sozinho. */
export const Sumario = Node.create({
  name: "sumario",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-sumario]" }],
  renderHTML: () => ["div", { "data-sumario": "", class: "sumario" }],
  addNodeView() {
    return ({ editor }) => {
      const dom = document.createElement("div");
      dom.className = "sumario";
      dom.contentEditable = "false";
      const desenhar = () => {
        const titulos = titulosDe(editor.getJSON() as No);
        dom.replaceChildren();
        const h = document.createElement("div");
        h.className = "sumario-titulo";
        h.textContent = "Sumário";
        dom.append(h);
        if (!titulos.length) {
          const v = document.createElement("div");
          v.className = "sumario-vazio";
          v.textContent = "Use Título 1, 2 ou 3 no texto e eles aparecem aqui.";
          dom.append(v);
        }
        for (const t of titulos) {
          const d = document.createElement("div");
          d.className = `sumario-item nivel-${t.nivel}`;
          d.textContent = t.texto;
          dom.append(d);
        }
      };
      desenhar();
      editor.on("update", desenhar);
      return { dom, destroy: () => editor.off("update", desenhar), ignoreMutation: () => true };
    };
  },
});

/** Nota de rodapé: um número no texto; o texto da nota vai para o pé da página no .docx e no PDF. */
export const NotaRodape = Node.create({
  name: "notaRodape",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ texto: { default: "" } }),
  parseHTML: () => [{ tag: "sup[data-nota]", getAttrs: (el) => ({ texto: (el as HTMLElement).getAttribute("data-nota") ?? "" }) }],
  renderHTML: ({ HTMLAttributes }) => ["sup", { "data-nota": HTMLAttributes.texto, class: "nota-rodape", title: HTMLAttributes.texto }],
});

/** O documento guarda cabeçalho, rodapé e número de página (valem para todas as folhas). */
export const Documento = Document.extend({
  addAttributes: () => ({ cabecalho: { default: "" }, rodape: { default: "" }, numeroPagina: { default: false } }),
});

/** Espaçamento entre linhas do parágrafo (1, 1,15, 1,5, 2). */
export const Entrelinhas = Extension.create({
  name: "entrelinhas",
  addGlobalAttributes: () => [{
    types: ["paragraph", "heading"],
    attributes: {
      entrelinhas: {
        default: null,
        parseHTML: (el) => { const v = parseFloat((el as HTMLElement).style.lineHeight); return v >= 1 && v <= 3 ? v : null; },
        renderHTML: (a) => (a.entrelinhas ? { style: `line-height: ${a.entrelinhas}` } : {}),
      },
    },
  }],
});

/** Recuo do parágrafo à esquerda, em passos de 1,25 cm (até 8). */
export const Recuo = Extension.create({
  name: "recuo",
  addGlobalAttributes: () => [{
    types: ["paragraph", "heading"],
    attributes: {
      recuo: {
        default: 0,
        parseHTML: (el) => Math.min(8, Math.round((parseFloat((el as HTMLElement).style.marginLeft) || 0) / 47.24)),
        renderHTML: (a) => (a.recuo ? { style: `margin-left: ${(a.recuo * 1.25).toFixed(2)}cm` } : {}),
      },
    },
  }],
});

export const Sobrescrito = Mark.create({
  name: "sobrescrito",
  excludes: "subscrito",
  parseHTML: () => [{ tag: "sup", getAttrs: (el) => ((el as HTMLElement).hasAttribute("data-nota") ? false : null) }],
  renderHTML: () => ["sup", 0],
  addKeyboardShortcuts() { return { "Mod-.": () => this.editor.commands.toggleMark(this.name) }; },
});

export const Subscrito = Mark.create({
  name: "subscrito",
  excludes: "sobrescrito",
  parseHTML: () => [{ tag: "sub" }],
  renderHTML: () => ["sub", 0],
  addKeyboardShortcuts() { return { "Mod-,": () => this.editor.commands.toggleMark(this.name) }; },
});

/** Comentário preso a um trecho do texto. */
export const Comentario = Mark.create({
  name: "comentario",
  inclusive: false,
  excludes: "",
  addAttributes: () => ({ id: { default: "" }, texto: { default: "" }, quando: { default: 0 } }),
  parseHTML: () => [{ tag: "span[data-comentario]", getAttrs: (el) => ({ id: (el as HTMLElement).dataset.id ?? "", texto: (el as HTMLElement).dataset.comentario ?? "", quando: Number((el as HTMLElement).dataset.quando) || 0 }) }],
  renderHTML: ({ HTMLAttributes }) => ["span", { class: "comentario", "data-id": HTMLAttributes.id, "data-comentario": HTMLAttributes.texto, "data-quando": HTMLAttributes.quando, title: HTMLAttributes.texto }],
});

const chave = new PluginKey<{ espacos: number[] }>("paginacao");

/** Mede os blocos e empurra para a folha seguinte o que não cabe no fim da folha. */
export const Paginacao = Extension.create<{ aoPaginar: (paginas: number) => void }>({
  name: "paginacao",
  addOptions: () => ({ aoPaginar: () => {} }),
  addProseMirrorPlugins() {
    const aoPaginar = this.options.aoPaginar;
    let quadro = 0;
    return [
      new Plugin({
        key: chave,
        state: {
          init: () => ({ espacos: [] as number[] }),
          apply: (tr, v) => tr.getMeta(chave) ?? v,
        },
        props: {
          decorations(state) {
            const { espacos } = chave.getState(state)!;
            const decos: Decoration[] = [];
            let i = 0;
            state.doc.forEach((_, pos) => {
              const h = espacos[i++] ?? 0;
              if (h > 0) {
                decos.push(Decoration.widget(pos, () => {
                  const d = document.createElement("div");
                  d.className = "espaco-pagina";
                  d.style.height = `${h}px`;
                  d.contentEditable = "false";
                  return d;
                }, { side: -1, key: `esp-${pos}-${h}`, ignoreSelection: true }));
              }
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
        view: (view) => {
          const medir = () => {
            quadro = 0;
            const blocos: Bloco[] = [];
            view.state.doc.forEach((no, pos) => {
              const el = view.nodeDOM(pos) as HTMLElement | null;
              const estilo = el ? getComputedStyle(el) : null;
              blocos.push({
                altura: el ? el.offsetHeight + parseFloat(estilo!.marginBottom || "0") + parseFloat(estilo!.marginTop || "0") : 0,
                quebraDepois: no.type.name === "quebraPagina",
                comProximo: no.type.name === "heading",
              });
            });
            const r = paginar(blocos);
            const atuais = chave.getState(view.state)!.espacos;
            aoPaginar(r.paginas);
            if (r.espacos.length !== atuais.length || r.espacos.some((e, i) => Math.abs(e - atuais[i]) > 1)) {
              view.dispatch(view.state.tr.setMeta(chave, { espacos: r.espacos }).setMeta("addToHistory", false));
            }
          };
          const agendar = () => { if (!quadro) quadro = requestAnimationFrame(medir); };
          agendar();
          const fontes = () => agendar();
          document.fonts?.addEventListener?.("loadingdone", fontes);
          return {
            update: (v, antes) => { if (!v.state.doc.eq(antes.doc)) agendar(); },
            destroy: () => { cancelAnimationFrame(quadro); document.fonts?.removeEventListener?.("loadingdone", fontes); },
          };
        },
      }),
    ];
  },
});

/** Imagem colada ou arrastada entra no documento (gif e webp viram PNG para o PDF). */
export function lerImagem(arquivo: File): Promise<string> {
  return new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result);
      if (/^data:image\/(png|jpe?g);/i.test(url)) return ok(url);
      const img = new window.Image();
      img.onload = () => { const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext("2d")!.drawImage(img, 0, 0); ok(c.toDataURL("image/png")); };
      img.onerror = () => erro(new Error("imagem inválida"));
      img.src = url;
    };
    r.onerror = () => erro(r.error);
    r.readAsDataURL(arquivo);
  });
}

const ImagensColadas = Extension.create({
  name: "imagensColadas",
  addProseMirrorPlugins() {
    const editor = this.editor;
    const inserir = (arquivos: File[], pos?: number) => {
      Promise.all(arquivos.map(lerImagem)).then((srcs) => {
        const ch = editor.chain().focus();
        if (pos !== undefined) ch.setTextSelection(pos);
        ch.insertContent(srcs.map((src) => ({ type: "image", attrs: { src } }))).run();
      }).catch(() => {});
    };
    const imagens = (l?: FileList | null) => [...(l ?? [])].filter((f) => f.type.startsWith("image/"));
    return [new Plugin({
      props: {
        handlePaste: (_v, e) => { const f = imagens(e.clipboardData?.files); if (!f.length) return false; inserir(f); return true; },
        handleDrop: (v, e) => {
          const f = imagens((e as DragEvent).dataTransfer?.files);
          if (!f.length) return false;
          e.preventDefault();
          inserir(f, v.posAtCoords({ left: (e as DragEvent).clientX, top: (e as DragEvent).clientY })?.pos);
          return true;
        },
      },
    })];
  },
});

export function criarEditor(el: HTMLElement, opcoes: { aoMudar: () => void; aoPaginar: (n: number) => void; aoSelecionar: () => void }): Editor {
  return new Editor({
    element: el,
    extensions: [
      Documento, Entrelinhas, Recuo, Sobrescrito, Subscrito, Busca,
      StarterKit.configure({ document: false, heading: { levels: [1, 2, 3] }, link: { openOnClick: false, autolink: true }, codeBlock: false }),
      TextStyle, Color, FontFamily, FontSize,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ allowBase64: true, inline: false }),
      TableKit.configure({ table: { resizable: false } }),
      TaskList, TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "Comece a escrever…" }),
      QuebraPagina,
      Sumario, NotaRodape, Comentario,
      ImagensColadas,
      Paginacao.configure({ aoPaginar: opcoes.aoPaginar }),
    ],
    editorProps: { attributes: { class: "texto-doc", spellcheck: "true", lang: "pt-BR" } },
    onUpdate: opcoes.aoMudar,
    onSelectionUpdate: opcoes.aoSelecionar,
    onTransaction: opcoes.aoSelecionar,
  });
}