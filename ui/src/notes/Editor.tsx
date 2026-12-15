import { onCleanup, onMount } from "solid-js";
import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap, placeholder, drawSelection } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxHighlighting, HighlightStyle } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { previaAoVivo } from "./vivo";
import { alternarMarcacao, extensaoDaImagem, paraBase64 } from "./marcacao";
import { notasApi } from "./api";

const cores = HighlightStyle.define([
  { tag: tags.link, color: "var(--primary-ink)" },
  { tag: tags.url, color: "var(--text3)" },
  { tag: [tags.processingInstruction, tags.meta], color: "var(--text3)" },
  { tag: tags.monospace, fontFamily: "var(--font-mono, monospace)" },
]);

export type ControleEditor = { focar: () => void };

export default function Editor(props: {
  texto: string;
  somenteLeitura: boolean;
  resolverImagem: (src: string) => string;
  aoMudar: (texto: string) => void;
  aoErro: (msg: string) => void;
  controle?: (c: ControleEditor) => void;
}) {
  let caixa!: HTMLDivElement;
  let view: EditorView | undefined;
  const leitura = new Compartment();

  const marcar = (m: string) => (v: EditorView) => {
    const r = v.state.selection.main;
    const res = alternarMarcacao(v.state.doc.toString(), r.from, r.to, m);
    v.dispatch({ changes: res.mudancas, selection: { anchor: res.de, head: res.ate } });
    return true;
  };

  const colarImagens = async (v: EditorView, arquivos: File[], pos: number) => {
    const links: string[] = [];
    for (const arq of arquivos) {
      const ext = extensaoDaImagem(arq.type, arq.name);
      if (!ext) continue;
      try {
        const rel = await notasApi.salvarAnexo(paraBase64(new Uint8Array(await arq.arrayBuffer())), ext);
        links.push(`![](${rel})`);
      } catch (e) {
        props.aoErro(`Não consegui salvar a imagem: ${e}`);
      }
    }
    if (links.length) {
      const insert = links.join("\n") + "\n";
      v.dispatch({ changes: { from: pos, insert }, selection: { anchor: pos + insert.length } });
    }
  };
  const imagensDe = (lista?: FileList | null) => [...(lista ?? [])].filter((f) => extensaoDaImagem(f.type, f.name));

  onMount(() => {
    view = new EditorView({
      parent: caixa,
      state: EditorState.create({
        doc: props.texto,
        extensions: [
          history(),
          drawSelection(),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(cores),
          previaAoVivo((src) => props.resolverImagem(src)),
          placeholder("Comece a escrever. A primeira linha vira o título."),
          keymap.of([
            { key: "Mod-b", run: marcar("**") },
            { key: "Mod-i", run: marcar("*") },
            ...defaultKeymap,
            ...historyKeymap,
            indentWithTab,
          ]),
          leitura.of([EditorState.readOnly.of(props.somenteLeitura), EditorView.editable.of(!props.somenteLeitura)]),
          EditorView.updateListener.of((u) => u.docChanged && props.aoMudar(u.state.doc.toString())),
          EditorView.domEventHandlers({
            paste: (e, v) => {
              const imgs = imagensDe(e.clipboardData?.files);
              if (!imgs.length || props.somenteLeitura) return false;
              e.preventDefault();
              colarImagens(v, imgs, v.state.selection.main.from);
              return true;
            },
            drop: (e, v) => {
              const imgs = imagensDe(e.dataTransfer?.files);
              if (!imgs.length || props.somenteLeitura) return false;
              e.preventDefault();
              colarImagens(v, imgs, v.posAtCoords({ x: e.clientX, y: e.clientY }) ?? v.state.doc.length);
              return true;
            },
          }),
        ],
      }),
    });
    props.controle?.({ focar: () => view?.focus() });
  });
  onCleanup(() => view?.destroy());

  return <div class="editor" ref={caixa} classList={{ leitura: props.somenteLeitura }} />;
}