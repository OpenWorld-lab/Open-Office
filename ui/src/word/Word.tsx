import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
import type { Editor } from "@tiptap/core";
import MarkdownIt from "markdown-it";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import "@fontsource/roboto/400.css"; import "@fontsource/roboto/400-italic.css"; import "@fontsource/roboto/700.css"; import "@fontsource/roboto/700-italic.css";
import "@fontsource/roboto-serif/400.css"; import "@fontsource/roboto-serif/400-italic.css"; import "@fontsource/roboto-serif/700.css"; import "@fontsource/roboto-serif/700-italic.css";
import "@fontsource/roboto-mono/400.css"; import "@fontsource/roboto-mono/700.css";
import { dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { quandoFoi } from "../kit/tempo";
import { deBase64, extensao, nomeDoArquivo, paraBase64, semExtensao, wordApi } from "./api";
import { FONTES, comentariosDe, contarPalavras, deDocx, paraDocx, paraMarkdown, paraPdf, perdeNoMarkdown, tarefasDoMarkdown, tituloDe, type No } from "./converter";
import { criarEditor, lerImagem } from "./editor";
import { buscar, estadoBusca, irPara, substituir, substituirTudo } from "./busca";
import { A4, PASSO } from "./pagina";
import "./word.css";

type Aberto = { caminho: string | null; rascunho: string | null; formato: "docx" | "md"; deFora: boolean; titulo: string };
const md = new MarkdownIt({ html: false, linkify: true });
const TAMANHOS = ["8", "9", "10", "11", "12", "14", "16", "18", "20", "24", "28", "36"];
const novoId = () => `r-${Date.now().toString(36)}`;

const ICONES: Record<string, string> = {
  desfazer: "M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62A7.98 7.98 0 0 1 20.36 16l2.37-.78A10.5 10.5 0 0 0 12.5 8z",
  refazer: "M18.4 10.6C16.55 9 14.15 8 11.5 8a10.5 10.5 0 0 0-9.97 7.22l2.36.78a8 8 0 0 1 12.73-3.62L13 16h9V7z",
  esq: "M3 5h18v2H3zm0 4h12v2H3zm0 4h18v2H3zm0 4h12v2H3z",
  centro: "M3 5h18v2H3zm3 4h12v2H6zm-3 4h18v2H3zm3 4h12v2H6z",
  dir: "M3 5h18v2H3zm6 4h12v2H9zm-6 4h18v2H3zm6 4h12v2H9z",
  just: "M3 5h18v2H3zm0 4h18v2H3zm0 4h18v2H3zm0 4h18v2H3z",
  marcadores: "M3 5h3v3H3zm5 .5h13v2H8zM3 11h3v3H3zm5 .5h13v2H8zM3 17h3v3H3zm5 .5h13v2H8z",
  numeros: "M3 4h2v4H4V5H3zM8 5h13v2H8zM3 11h3v1H4v1h2v1H3v-2h2v-1H3zm5 0h13v2H8zM3 16h3v4H3v-1h2v-.5H4v-1h1V17H3zm5 1h13v2H8z",
  tarefas: "M3 4h5v5H3zm1.5 1.5v2h2v-2zM10 5.5h11v2H10zM2.5 14.5l1.2-1.2 1.3 1.3 2.8-2.8 1.2 1.2-4 4zM10 13h11v2H10z",
  link: "M10.6 13.4a1 1 0 0 1 0-1.4l3-3a1 1 0 1 1 1.4 1.4l-3 3a1 1 0 0 1-1.4 0zM7 18a3 3 0 0 1-2.1-5.1l2.5-2.5 1.4 1.4-2.5 2.5a1 1 0 1 0 1.4 1.4l2.5-2.5 1.4 1.4-2.5 2.5A3 3 0 0 1 7 18zm9.6-4.4-1.4-1.4 2.5-2.5a1 1 0 1 0-1.4-1.4l-2.5 2.5-1.4-1.4 2.5-2.5a3 3 0 1 1 4.2 4.2z",
  imagem: "M4 5h16v14H4zm2 2v8l3.5-4 2.5 3 3.5-4.5L18 15V7zm3 1.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z",
  tabela: "M3 4h18v16H3zm2 2v3h6V6zm8 0v3h6V6zM5 11v3h6v-3zm8 0v3h6v-3zM5 16v2h6v-2zm8 0v2h6v-2z",
  quebra: "M4 3h16v6H4zm0 12h16v6H4zM2 11.5h4v1H2zm6 0h3v1H8zm5 0h3v1h-3zm5 0h4v1h-4z",
  limpar: "M6 5h12v2h-5l-3.5 12h-2L11 7H6zm9.3 9.3 1.4-1.4L19 15.2l2.3-2.3 1.4 1.4-2.3 2.3 2.3 2.3-1.4 1.4-2.3-2.3-2.3 2.3-1.4-1.4 2.3-2.3z",
  salvar: "M5 3h11l3 3v15H5zm2 2v5h9V5zm2 9v5h6v-5z",
  marca: "M15.2 3 21 8.8l-8.5 8.5H6.7v-5.8zM3 20h18v2H3z",
};
const I = (p: { n: string }) => <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d={ICONES[p.n]} /></svg>;

export default function Word(props: { caminho: string | null }) {
  const [aberto, setAberto] = createSignal<Aberto | null>(null);
  const [status, setStatus] = createSignal<"salvo" | "editando" | "salvando" | "erro">("salvo");
  const [paginas, setPaginas] = createSignal(1);
  const [verComentarios, setVerComentarios] = createSignal(false);
  const [palavras, setPalavras] = createSignal(0);
  const [zoom, setZoom] = createSignal(100);
  const [versao, setVersao] = createSignal(0);
  const [aviso, setAviso] = createSignal("");
  const [faixa, setFaixa] = createSignal("");
  const [pedindoLink, setPedindoLink] = createSignal(false);
  const [pedindo, setPedindo] = createSignal<{ titulo: string; rotulo: string; inicial: string; botao: string; aplicar: (t: string) => void } | null>(null);
  const [recentes, { refetch: recarregarRecentes }] = createResource(() => wordApi.recentes().catch(() => []));
  const [rascunhos, { refetch: recarregarRascunhos }] = createResource(() => wordApi.rascunhos().catch(() => []));
  let caixa!: HTMLDivElement;
  let editor: Editor | undefined;
  let espera: ReturnType<typeof setTimeout> | undefined;
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  let mudou = false;
  let salvando: Promise<void> | null = null;

  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 6000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e instanceof Error ? e.message : e)); } };
  const ed = () => { versao(); return editor; };
  const doc = () => editor!.getJSON() as No;

  // ---------- salvar ----------
  async function gravar(a: Aberto, caminho: string, formato: "docx" | "md", guardarOriginal: boolean) {
    const d = doc();
    if (formato === "md") {
      const pasta = `${semExtensao(nomeDoArquivo(caminho))}_imagens`;
      const { md: texto, imagens } = paraMarkdown(d, pasta);
      if (imagens.length) await wordApi.gravarImagens(caminho.replace(/[^\\/]+$/, "") + pasta, imagens);
      await wordApi.gravar(caminho, paraBase64(new TextEncoder().encode(texto)), false);
    } else {
      const copia = await wordApi.gravar(caminho, paraBase64(await paraDocx(d, a.titulo || semExtensao(nomeDoArquivo(caminho)))), guardarOriginal);
      if (copia) avisar(`O arquivo original foi guardado como "${nomeDoArquivo(copia)}".`);
    }
  }
  async function salvarAgora(): Promise<void> {
    clearTimeout(espera);
    if (salvando) await salvando;
    const a = aberto();
    if (!a || !editor || !mudou) return;
    mudou = false;
    setStatus("salvando");
    salvando = (async () => {
      try {
        const titulo = tituloDe(doc()) || "Sem título";
        if (a.caminho) {
          await gravar(a, a.caminho, a.formato, a.deFora);
          if (a.deFora) setAberto({ ...a, deFora: false });
        } else if (a.rascunho) {
          await wordApi.guardarRascunho(a.rascunho, JSON.stringify({ titulo, doc: doc() }));
          setAberto({ ...a, titulo });
        }
        setStatus(mudou ? "editando" : "salvo");
      } catch (e) {
        mudou = true;
        setStatus("erro");
        avisar(`Não consegui salvar: ${e instanceof Error ? e.message : e}`);
      }
    })();
    await salvando;
    salvando = null;
  }
  const aoMudar = () => {
    mudou = true;
    setStatus("editando");
    setPalavras(contarPalavras(doc()));
    clearTimeout(espera);
    espera = setTimeout(salvarAgora, 1000);
  };

  // ---------- abrir ----------
  const mostrar = (a: Aberto, conteudo: any, aviso = "") => {
    setAberto(a);
    setFaixa(aviso);
    mudou = false;
    setStatus("salvo");
    queueMicrotask(() => {
      if (!editor) editor = criarEditor(caixa, { aoMudar, aoPaginar: setPaginas, aoSelecionar: () => setVersao((v) => v + 1) });
      editor.commands.setContent(conteudo, { emitUpdate: false });
      editor.commands.focus("start");
      setPalavras(contarPalavras(doc()));
      setVersao((v) => v + 1);
    });
  };
  async function carregar(caminho: string) {
    await salvarAgora();
    if (!(await wordApi.existe(caminho))) {
      await wordApi.esquecer(caminho);
      recarregarRecentes();
      throw new Error("Esse arquivo não existe mais (foi movido ou apagado). Ele saiu dos recentes.");
    }
    const ext = extensao(caminho);
    const bytes = deBase64(await wordApi.ler(caminho));
    const titulo = semExtensao(nomeDoArquivo(caminho));
    if (ext === "md" || ext === "markdown" || ext === "txt") {
      const pasta = caminho.replace(/[^\\/]+$/, "");
      let html = tarefasDoMarkdown(md.render(new TextDecoder().decode(bytes)));
      // imagens locais do .md entram no documento
      for (const m of [...html.matchAll(/<img src="([^"]+)"/g)]) {
        const rel = decodeURI(m[1]);
        if (/^(https?:|data:)/.test(rel)) continue;
        try {
          const b64 = await wordApi.ler(pasta + rel.replace(/\//g, caminho.includes("\\") ? "\\" : "/"));
          const tipo = ({ jpg: "jpeg", jpeg: "jpeg", png: "png", gif: "gif", webp: "webp", svg: "svg+xml" } as Record<string, string>)[extensao(rel)] ?? "png";
          html = html.replace(m[0], `<img src="data:image/${tipo};base64,${b64}"`);
        } catch { /* imagem que não existe fica de fora */ }
      }
      mostrar({ caminho, rascunho: null, formato: "md", deFora: false, titulo }, html);
    } else if (ext === "docx") {
      const r = await deDocx(bytes);
      mostrar({ caminho, rascunho: null, formato: "docx", deFora: !r.fiel, titulo }, r.doc ?? r.html,
        r.fiel ? "" : "Este arquivo veio de outro programa: textos, listas, tabelas e imagens entraram, mas fontes, cores e alinhamentos podem ter mudado. Ao salvar, o original fica guardado ao lado.");
    } else throw new Error("O Open Word abre arquivos .docx e .md.");
    await wordApi.marcarRecente(caminho, titulo);
    recarregarRecentes();
  }
  const abrirArquivo = () => tentar(async () => {
    const c = await open({ filters: [{ name: "Documentos", extensions: ["docx", "md", "markdown"] }] });
    if (typeof c === "string") await carregar(c);
  });
  const novo = () => tentar(async () => {
    await salvarAgora();
    mostrar({ caminho: null, rascunho: novoId(), formato: "docx", deFora: false, titulo: "" }, "");
  });
  const abrirRascunho = (id: string) => tentar(async () => {
    await salvarAgora();
    const j = JSON.parse(await wordApi.lerRascunho(id));
    mostrar({ caminho: null, rascunho: id, formato: "docx", deFora: false, titulo: j.titulo ?? "" }, j.doc);
  });
  const apagarRascunho = (id: string, titulo: string) => tentar(async () => {
    if (!(await ask(`O rascunho "${titulo || "Sem título"}" vai ser apagado. Não dá para desfazer.`, { title: "Apagar rascunho?", kind: "warning", okLabel: "Apagar", cancelLabel: "Cancelar" }))) return;
    await wordApi.apagarRascunho(id);
    recarregarRascunhos();
  });
  const salvarComo = () => tentar(async () => {
    const a = aberto();
    if (!a || !editor) return;
    const nome = a.caminho ? nomeDoArquivo(a.caminho) : `${(tituloDe(doc()) || "Documento").replace(/[<>:"/\\|?*]/g, "-")}.docx`;
    const c = await save({ defaultPath: nome, filters: [{ name: "Documento do Word", extensions: ["docx"] }, { name: "Markdown", extensions: ["md"] }] });
    if (!c) return;
    const formato = extensao(c) === "md" ? "md" : "docx";
    if (formato === "md" && perdeNoMarkdown(doc()) &&
      !(await ask("O Markdown não guarda cor, alinhamento, fonte, tamanho nem sublinhado. Salvar assim mesmo?", { title: "Salvar em .md?", kind: "warning", okLabel: "Salvar em .md", cancelLabel: "Cancelar" }))) return;
    setStatus("salvando");
    await gravar(a, c, formato, false);
    if (a.rascunho) { await wordApi.apagarRascunho(a.rascunho); recarregarRascunhos(); }
    const titulo = semExtensao(nomeDoArquivo(c));
    setAberto({ caminho: c, rascunho: null, formato, deFora: false, titulo });
    mudou = false;
    setStatus("salvo");
    await wordApi.marcarRecente(c, titulo);
    recarregarRecentes();
    avisar(`Salvo em ${nomeDoArquivo(c)}.`);
  });
  const salvar = () => (aberto()?.caminho ? (mudou = true, salvarAgora()) : salvarComo());
  const exportarPdf = () => tentar(async () => {
    const a = aberto();
    if (!a || !editor) return;
    const base = a.caminho ? semExtensao(nomeDoArquivo(a.caminho)) : (tituloDe(doc()) || "Documento").replace(/[<>:"/\\|?*]/g, "-");
    const c = await save({ defaultPath: `${base}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!c) return;
    avisar("Gerando o PDF…");
    await wordApi.gravar(c, paraBase64(await paraPdf(doc(), base)), false);
    avisar(`PDF salvo: ${nomeDoArquivo(c)}.`);
  });
  const fechar = () => tentar(async () => { await salvarAgora(); setAberto(null); recarregarRecentes(); recarregarRascunhos(); });

  // ---------- inserir ----------
  const inserirImagem = () => tentar(async () => {
    const c = await open({ filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp"] }] });
    if (typeof c !== "string") return;
    const tipo = ({ jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp" } as Record<string, string>)[extensao(c)] ?? "image/png";
    const src = await lerImagem(new File([deBase64(await wordApi.ler(c)) as BlobPart], nomeDoArquivo(c), { type: tipo }));
    editor?.chain().focus().setImage({ src, alt: semExtensao(nomeDoArquivo(c)) }).run();
  });

  // ---------- atalhos e eventos ----------
  const atalho = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    const fazer = (f: () => void) => { e.preventDefault(); f(); };
    if (k === "s" && e.shiftKey) fazer(salvarComo);
    else if (k === "s") fazer(salvar);
    else if (k === "o") fazer(abrirArquivo);
    else if (k === "n") fazer(novo);
    else if (k === "p" && aberto()) fazer(exportarPdf);
    else if (k === "f" && aberto()) fazer(() => abrirBusca(false));
    else if (k === "h" && aberto()) fazer(() => abrirBusca(true));
    else if (e.altKey && ["1", "2", "3"].includes(e.key)) fazer(() => editor?.chain().focus().toggleHeading({ level: Number(e.key) as 1 | 2 | 3 }).run());
  };
  onMount(async () => {
    window.addEventListener("keydown", atalho);
    if (props.caminho) tentar(() => carregar(props.caminho!));
    // Só para o teste de ponta a ponta (a janela de salvar do sistema não dá para automatizar).
    if (localStorage.getItem("open-office-e2e") === "1")
      (window as any).__word = { pdf: async (c: string) => wordApi.gravar(c, paraBase64(await paraPdf(doc(), "teste")), false) };
    if (!dentroDoApp) return;
    const j = getCurrentWebviewWindow();
    const p1 = await j.listen<{ caminho?: string }>("abrir-item", (e) => e.payload.caminho && tentar(() => carregar(e.payload.caminho!)));
    const p2 = await j.onCloseRequested(async () => { await salvarAgora(); });
    onCleanup(() => { p1(); p2(); });
  });
  onCleanup(() => { window.removeEventListener("keydown", atalho); editor?.destroy(); });

  const estiloAtual = () => {
    const e = ed();
    if (!e) return "p";
    for (const l of [1, 2, 3]) if (e.isActive("heading", { level: l })) return `h${l}`;
    return e.isActive("blockquote") ? "q" : "p";
  };
  const mudarEstilo = (v: string) => {
    const c = editor!.chain().focus();
    if (v === "q") c.setParagraph().toggleBlockquote().run();
    else if (v === "p") (editor!.isActive("blockquote") ? c.toggleBlockquote() : c).setParagraph().run();
    else c.setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run();
  };
  const ativo = (nome: string, attrs?: Record<string, any>) => !!ed()?.isActive(nome, attrs);
  const alinhado = (a: string) => !!ed()?.isActive({ textAlign: a });
  const Botao = (p: { titulo: string; icone?: string; texto?: string; ligado?: boolean; fazer: () => void; classe?: string }) => (
    <button class={`ferr ${p.classe ?? ""}`} classList={{ ligado: !!p.ligado }} title={p.titulo} aria-label={p.titulo} aria-pressed={p.ligado}
      onMouseDown={(e) => e.preventDefault()} onClick={p.fazer}>
      {p.icone ? <I n={p.icone} /> : p.texto}
    </button>
  );
  const ch = () => editor!.chain().focus();
  const pagina = () => { versao(); return (editor?.state.doc.attrs ?? {}) as { cabecalho: string; rodape: string; numeroPagina: boolean }; };
  const [pedindoPagina, setPedindoPagina] = createSignal(false);
  const mudarPagina = (v: { cabecalho: string; rodape: string; numeroPagina: boolean }) => {
    const tr = editor!.state.tr;
    for (const [k, x] of Object.entries(v)) tr.setDocAttribute(k, x);
    editor!.view.dispatch(tr);
  };
  const entrelinhas = () => { versao(); return String(editor?.getAttributes(editor.isActive("heading") ? "heading" : "paragraph").entrelinhas ?? ""); };
  const mudarEntrelinhas = (v: string) => ch().updateAttributes("paragraph", { entrelinhas: v ? Number(v) : null }).updateAttributes("heading", { entrelinhas: v ? Number(v) : null }).run();
  // ---------- localizar e substituir ----------
  const [busca, setBusca] = createSignal<null | { substituir: boolean }>(null);
  const [termo, setTermo] = createSignal("");
  const [por, setPor] = createSignal("");
  const [maiusc, setMaiusc] = createSignal(false);
  const achados = () => { versao(); return editor ? estadoBusca(editor) : { achados: [], atual: 0 }; };
  const abrirBusca = (sub: boolean) => {
    const sel = editor && !editor.state.selection.empty ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, " ") : "";
    if (sel && sel.length < 80) setTermo(sel);
    setBusca({ substituir: sub });
    if (editor) buscar(editor, termo(), maiusc());
    setTimeout(() => (document.querySelector(".busca-word input") as HTMLInputElement | null)?.select());
  };
  const fecharBusca = () => { setBusca(null); if (editor) { buscar(editor, "", false); editor.commands.focus(); } };
  const trocarTudo = () => { if (!editor) return; const n = substituirTudo(editor, por()); avisar(n ? `${n} ${n === 1 ? "troca feita" : "trocas feitas"}. Ctrl+Z desfaz.` : "Nada encontrado."); };
  // ---------- recuo ----------
  const naLista = () => ativo("listItem") || ativo("taskItem");
  const mudarRecuo = (d: 1 | -1) => {
    if (naLista()) { const tipo = ativo("taskItem") ? "taskItem" : "listItem"; d > 0 ? ch().sinkListItem(tipo).run() : ch().liftListItem(tipo).run(); return; }
    const tipo = ativo("heading") ? "heading" : "paragraph";
    const atual = Number(editor?.getAttributes(tipo).recuo ?? 0);
    ch().updateAttributes(tipo, { recuo: Math.max(0, Math.min(8, atual + d)) }).run();
  };
  const comentarios = () => { versao(); return editor ? comentariosDe(editor.getJSON() as No) : []; };
  const posDoComentario = (id: string) => {
    let de = -1, ate = -1;
    editor!.state.doc.descendants((n, pos) => {
      if (n.isText && n.marks.some((m) => m.type.name === "comentario" && m.attrs.id === id)) { if (de < 0) de = pos; ate = pos + n.nodeSize; }
    });
    return de < 0 ? null : { from: de, to: ate };
  };
  const tirarComentario = (id: string) => {
    const tr = editor!.state.tr;
    const tipo = editor!.schema.marks.comentario;
    editor!.state.doc.descendants((n, pos) => {
      const m = n.isText && n.marks.find((x) => x.type === tipo && x.attrs.id === id);
      if (m) tr.removeMark(pos, pos + n.nodeSize, m);
    });
    editor!.view.dispatch(tr);
  };
  const comentar = () => {
    if (editor!.state.selection.empty) { avisar("Selecione o trecho que vai receber o comentário."); return; }
    setPedindo({ titulo: "Comentário", rotulo: "Comentário", inicial: "", botao: "Comentar", aplicar: (t) => { if (t) ch().setMark("comentario", { id: `c${Date.now().toString(36)}`, texto: t, quando: Date.now() }).run(); } });
  };
  const nota = () => {
    const atual = ativo("notaRodape") ? editor!.getAttributes("notaRodape").texto ?? "" : null;
    setPedindo({
      titulo: "Nota de rodapé", rotulo: "Texto da nota", inicial: atual ?? "", botao: atual === null ? "Inserir nota" : "Mudar nota",
      aplicar: (t) => { if (!t) return; atual === null ? ch().insertContent({ type: "notaRodape", attrs: { texto: t } }).run() : ch().updateAttributes("notaRodape", { texto: t }).run(); },
    });
  };

  return (
    <div class="word" classList={{ "com-comentarios": !!aberto() && comentarios().length > 0, "com-busca": !!aberto() && !!busca(), "ver-comentarios": verComentarios() }}>
      <Show when={aberto()} fallback={
        <Inicio novo={novo} abrir={abrirArquivo} recentes={recentes() ?? []} rascunhos={rascunhos() ?? []}
          carregar={(c) => tentar(() => carregar(c))} abrirRascunho={abrirRascunho} apagarRascunho={apagarRascunho} />
      }>
        <header class="topo-word">
          <button class="icone-botao" title="Voltar para o início" aria-label="Voltar para o início" onClick={fechar}><Icone nome="voltar" tamanho={18} /></button>
          <div class="nome-doc">
            <b>{aberto()!.caminho ? nomeDoArquivo(aberto()!.caminho!) : (aberto()!.titulo || "Documento sem título")}</b>
            <span class="onde">{aberto()!.caminho ?? "Rascunho: ainda não foi salvo num arquivo"}</span>
          </div>
          <button class="botao" onClick={abrirArquivo} title="Abrir (Ctrl+O)"><Icone nome="pasta" tamanho={16} /> Abrir</button>
          <button class="botao" onClick={salvarComo} title="Salvar como (Ctrl+Shift+S)"><I n="salvar" /> {aberto()!.caminho ? "Salvar como" : "Salvar"}</button>
          <button class="botao primario" onClick={exportarPdf} title="Exportar PDF (Ctrl+P)"><Icone nome="exportar" tamanho={16} /> PDF</button>
        </header>

        <div class="ferramentas" role="toolbar" aria-label="Formatação" ref={(el) => {
          const medir = () => document.documentElement.style.setProperty("--topo-word", `${el.getBoundingClientRect().bottom}px`);
          const ro = new ResizeObserver(medir);
          ro.observe(el);
          onCleanup(() => ro.disconnect());
        }}>
          <Botao titulo="Desfazer (Ctrl+Z)" icone="desfazer" fazer={() => ch().undo().run()} />
          <Botao titulo="Refazer (Ctrl+Y)" icone="refazer" fazer={() => ch().redo().run()} />
          <span class="sep" />
          <select class="campo estilo" aria-label="Estilo" value={estiloAtual()} onChange={(e) => mudarEstilo(e.currentTarget.value)}>
            <option value="p">Normal</option><option value="h1">Título 1</option><option value="h2">Título 2</option><option value="h3">Título 3</option><option value="q">Citação</option>
          </select>
          <select class="campo fonte" aria-label="Fonte" value={ed()?.getAttributes("textStyle").fontFamily || "Roboto"} onChange={(e) => ch().setFontFamily(e.currentTarget.value).run()}>
            <For each={Object.entries(FONTES)}>{([v, f]) => <option value={v} style={{ "font-family": v }}>{f.nome}</option>}</For>
          </select>
          <select class="campo tamanho" aria-label="Tamanho da letra" value={parseFloat(ed()?.getAttributes("textStyle").fontSize || "12") + ""} onChange={(e) => ch().setFontSize(`${e.currentTarget.value}pt`).run()}>
            <For each={TAMANHOS}>{(t) => <option value={t}>{t}</option>}</For>
          </select>
          <span class="sep" />
          <Botao titulo="Negrito (Ctrl+B)" texto="N" classe="b" ligado={ativo("bold")} fazer={() => ch().toggleBold().run()} />
          <Botao titulo="Itálico (Ctrl+I)" texto="I" classe="i" ligado={ativo("italic")} fazer={() => ch().toggleItalic().run()} />
          <Botao titulo="Sublinhado (Ctrl+U)" texto="S" classe="u" ligado={ativo("underline")} fazer={() => ch().toggleUnderline().run()} />
          <Botao titulo="Tachado" texto="T" classe="s" ligado={ativo("strike")} fazer={() => ch().toggleStrike().run()} />
          <Botao titulo="Sobrescrito (Ctrl+.)" texto="x²" ligado={ativo("sobrescrito")} fazer={() => ch().toggleMark("sobrescrito").run()} />
          <Botao titulo="Subscrito (Ctrl+,)" texto="x₂" ligado={ativo("subscrito")} fazer={() => ch().toggleMark("subscrito").run()} />
          <label class="ferr cor" title="Cor do texto"><span style={{ "border-color": ed()?.getAttributes("textStyle").color || "currentColor" }}>A</span>
            <input type="color" aria-label="Cor do texto" value={ed()?.getAttributes("textStyle").color || "#000000"} onInput={(e) => ch().setColor(e.currentTarget.value).run()} /></label>
          <label class="ferr cor" title="Marca-texto"><I n="marca" />
            <input type="color" aria-label="Marca-texto" value={ed()?.getAttributes("highlight").color || "#fff59d"} onInput={(e) => ch().setHighlight({ color: e.currentTarget.value }).run()} /></label>
          <span class="sep" />
          <Botao titulo="Alinhar à esquerda" icone="esq" ligado={alinhado("left")} fazer={() => ch().setTextAlign("left").run()} />
          <Botao titulo="Centralizar" icone="centro" ligado={alinhado("center")} fazer={() => ch().setTextAlign("center").run()} />
          <Botao titulo="Alinhar à direita" icone="dir" ligado={alinhado("right")} fazer={() => ch().setTextAlign("right").run()} />
          <Botao titulo="Justificar" icone="just" ligado={alinhado("justify")} fazer={() => ch().setTextAlign("justify").run()} />
          <select class="campo entrelinhas" aria-label="Espaçamento entre linhas" title="Espaçamento entre linhas" value={entrelinhas()} onChange={(e) => mudarEntrelinhas(e.currentTarget.value)}>
            <option value="">↕ Normal</option><option value="1">↕ 1,0</option><option value="1.15">↕ 1,15</option><option value="1.5">↕ 1,5</option><option value="2">↕ 2,0</option>
          </select>
          <Botao titulo="Diminuir recuo" texto="⇤" fazer={() => mudarRecuo(-1)} />
          <Botao titulo="Aumentar recuo" texto="⇥" fazer={() => mudarRecuo(1)} />
          <span class="sep" />
          <Botao titulo="Lista com marcadores" icone="marcadores" ligado={ativo("bulletList")} fazer={() => ch().toggleBulletList().run()} />
          <Botao titulo="Lista numerada" icone="numeros" ligado={ativo("orderedList")} fazer={() => ch().toggleOrderedList().run()} />
          <Botao titulo="Lista de tarefas" icone="tarefas" ligado={ativo("taskList")} fazer={() => ch().toggleTaskList().run()} />
          <span class="sep" />
          <Botao titulo="Link" icone="link" ligado={ativo("link")} fazer={() => setPedindoLink(true)} />
          <Botao titulo="Inserir imagem" icone="imagem" fazer={inserirImagem} />
          <Botao titulo="Inserir tabela" icone="tabela" fazer={() => ch().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
          <Botao titulo="Quebra de página (Ctrl+Enter)" icone="quebra" fazer={() => ch().insertContent({ type: "quebraPagina" }).run()} />
          <span class="sep" />
          <Botao titulo="Sumário (lista os títulos e se atualiza sozinho)" texto="☰" fazer={() => ch().insertContent({ type: "sumario" }).run()} />
          <Botao titulo={ativo("notaRodape") ? "Mudar a nota de rodapé" : "Nota de rodapé"} texto="¹" ligado={ativo("notaRodape")} fazer={nota} />
          <Botao titulo="Comentário no trecho selecionado" texto="💬" fazer={comentar} />
          <Botao titulo="Localizar e substituir (Ctrl+F, Ctrl+H)" texto="⌕" ligado={!!busca()} fazer={() => (busca() ? fecharBusca() : abrirBusca(true))} />
          <Botao titulo="Cabeçalho, rodapé e número da página" texto="▤" ligado={!!(pagina().cabecalho || pagina().rodape || pagina().numeroPagina)} fazer={() => setPedindoPagina(true)} />
          <Botao titulo="Limpar formatação" icone="limpar" fazer={() => ch().unsetAllMarks().clearNodes().run()} />
          <Show when={ativo("table")}>
            <span class="sep" />
            <span class="grupo-tabela">
              <button class="botao fantasma" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().addRowAfter().run()}>+ Linha</button>
              <button class="botao fantasma" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().addColumnAfter().run()}>+ Coluna</button>
              <button class="botao fantasma" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().deleteRow().run()}>− Linha</button>
              <button class="botao fantasma" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().deleteColumn().run()}>− Coluna</button>
              <button class="botao fantasma" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().toggleHeaderRow().run()}>Cabeçalho</button>
              <button class="botao fantasma perigo" onMouseDown={(e) => e.preventDefault()} onClick={() => ch().deleteTable().run()}>Apagar tabela</button>
            </span>
          </Show>
        </div>

        <Show when={faixa()}><div class="faixa-word">{faixa()} <button class="mini" aria-label="Fechar aviso" onClick={() => setFaixa("")}><Icone nome="fechar" tamanho={14} /></button></div></Show>
      </Show>

      <div class="mesa" classList={{ escondida: !aberto() }}>
        <div class="escala" style={{ height: `${(paginas() * PASSO - A4.vao) * zoom() / 100 + 48}px` }}>
          <div class="folhas" style={{ transform: `scale(${zoom() / 100})`, width: `${A4.largura}px`, height: `${paginas() * PASSO - A4.vao}px` }}>
            <For each={Array.from({ length: paginas() }, (_, i) => i)}>{(i) => (
              <div class="folha" style={{ top: `${i * PASSO}px`, height: `${A4.altura}px` }}>
                <Show when={pagina().cabecalho}><div class="cab-folha" style={{ top: `${A4.margem * 0.4}px`, left: `${A4.margem}px`, right: `${A4.margem}px` }}>{pagina().cabecalho}</div></Show>
                <Show when={pagina().rodape || pagina().numeroPagina}>
                  <div class="rod-folha" style={{ bottom: `${A4.margem * 0.4}px`, left: `${A4.margem}px`, right: `${A4.margem}px` }}>{[pagina().rodape, pagina().numeroPagina ? String(i + 1) : ""].filter(Boolean).join("  ·  ")}</div>
                </Show>
              </div>
            )}</For>
            <div class="editor-word" ref={caixa} style={{ padding: `${A4.margem}px`, "min-height": `${A4.altura}px` }} />
          </div>
        </div>
      </div>

      <Show when={aberto()}>
        <footer class="rodape-word">
          <span>{paginas() === 1 ? "1 página" : `${paginas()} páginas`}</span>
          <span>{palavras() === 1 ? "1 palavra" : `${palavras()} palavras`}</span>
          <span class="status" classList={{ erro: status() === "erro" }}>
            {{ salvo: aberto()!.caminho ? "Salvo" : "Rascunho salvo", editando: "Editando…", salvando: "Salvando…", erro: "Não salvo" }[status()]}
          </span>
          <span class="espaco" />
          <button class="mini" aria-label="Diminuir zoom" onClick={() => setZoom(Math.max(50, zoom() - 10))}>−</button>
          <input type="range" min="50" max="200" step="10" value={zoom()} aria-label="Zoom" onInput={(e) => setZoom(Number(e.currentTarget.value))} />
          <button class="mini" aria-label="Aumentar zoom" onClick={() => setZoom(Math.min(200, zoom() + 10))}>+</button>
          <span class="zoom">{zoom()}%</span>
        </footer>
      </Show>

      <Show when={aberto() && busca()}>
        <div class="busca-word card" role="search" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); fecharBusca(); } }}>
          <div class="linha-busca">
            <input class="campo" placeholder="Localizar" aria-label="Localizar" value={termo()}
              onInput={(e) => { setTermo(e.currentTarget.value); if (editor) buscar(editor, termo(), maiusc()); }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (editor) irPara(editor, e.shiftKey ? -1 : 1); } }} />
            <span class="conta" aria-live="polite">{termo() ? (achados().achados.length ? `${achados().atual + 1} de ${achados().achados.length}` : "nenhum") : ""}</span>
            <button class="mini" aria-label="Anterior" title="Anterior (Shift+Enter)" onClick={() => editor && irPara(editor, -1)}>↑</button>
            <button class="mini" aria-label="Próximo" title="Próximo (Enter)" onClick={() => editor && irPara(editor, 1)}>↓</button>
            <button class="mini" classList={{ ligado: maiusc() }} aria-pressed={maiusc()} aria-label="Diferenciar maiúsculas e acentos" title="Diferenciar maiúsculas e acentos" onClick={() => { setMaiusc(!maiusc()); if (editor) buscar(editor, termo(), maiusc()); }}>Aa</button>
            <button class="mini" aria-label="Fechar busca" onClick={fecharBusca}><Icone nome="fechar" tamanho={14} /></button>
          </div>
          <Show when={busca()!.substituir} fallback={<button class="botao fantasma mais-busca" onClick={() => setBusca({ substituir: true })}>Substituir…</button>}>
            <div class="linha-busca">
              <input class="campo" placeholder="Substituir por" aria-label="Substituir por" value={por()} onInput={(e) => setPor(e.currentTarget.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (editor) substituir(editor, por()); } }} />
              <button class="botao fantasma" disabled={!achados().achados.length} onClick={() => editor && substituir(editor, por())}>Substituir</button>
              <button class="botao fantasma" disabled={!achados().achados.length} onClick={trocarTudo}>Tudo</button>
            </div>
          </Show>
        </div>
      </Show>
      <Show when={aberto() && comentarios().length}>
        <button class="botao botao-comentarios" aria-expanded={verComentarios()} onClick={() => setVerComentarios(!verComentarios())}>
          {verComentarios() ? "Esconder comentários" : `Comentários (${comentarios().length})`}
        </button>
        <aside class="painel-comentarios" aria-label="Comentários">
          <h2 class="micro-label">Comentários</h2>
          <For each={comentarios()}>{(c) => (
            <div class="comentario-card">
              <button class="trecho" title="Ir para o trecho" onClick={() => { const p = posDoComentario(c.id); if (p) ch().setTextSelection(p).scrollIntoView().run(); }}>“{c.trecho.slice(0, 60)}{c.trecho.length > 60 ? "…" : ""}”</button>
              <p>{c.texto}</p>
              <footer><span>{c.quando ? quandoFoi(c.quando) : ""}</span><button class="botao fantasma" onClick={() => tirarComentario(c.id)}>Resolver</button></footer>
            </div>
          )}</For>
        </aside>
      </Show>
      <Show when={pedindo()}>{(p) => <PedirTexto {...p()} fechar={() => setPedindo(null)} />}</Show>
      <Show when={pedindoPagina()}><PedirPagina inicial={pagina()} fechar={() => setPedindoPagina(false)} aplicar={(v) => { setPedindoPagina(false); mudarPagina(v); }} /></Show>
      <Show when={pedindoLink()}>
        <PedirLink inicial={editor?.getAttributes("link").href ?? ""} fechar={() => setPedindoLink(false)}
          aplicar={(url) => { setPedindoLink(false); url ? ch().extendMarkRange("link").setLink({ href: /^[a-z]+:/i.test(url) ? url : `https://${url}` }).run() : ch().extendMarkRange("link").unsetLink().run(); }} />
      </Show>
      <Show when={aviso()}><div class="aviso-word" role="status">{aviso()}</div></Show>
    </div>
  );
}

function Inicio(props: {
  novo: () => void; abrir: () => void; recentes: { caminho: string; titulo: string; aberto_em: number }[];
  rascunhos: { id: string; titulo: string; alterado_em: number }[];
  carregar: (c: string) => void; abrirRascunho: (id: string) => void; apagarRascunho: (id: string, titulo: string) => void;
}) {
  return (
    <div class="inicio-word">
      <div class="marca-word"><Icone nome="notas" tamanho={22} /> <h1>Open Word</h1></div>
      <div class="acoes-inicio">
        <button class="cartao-novo" onClick={props.novo}><span class="folhinha"><Icone nome="mais" tamanho={28} /></span><span>Documento em branco</span><small>Ctrl+N</small></button>
        <button class="cartao-novo" onClick={props.abrir}><span class="folhinha"><Icone nome="pasta" tamanho={28} /></span><span>Abrir arquivo</span><small>.docx ou .md · Ctrl+O</small></button>
      </div>
      <Show when={props.rascunhos.length}>
        <h2 class="micro-label">Rascunhos</h2>
        <ul class="lista-docs">
          <For each={props.rascunhos}>
            {(r) => (
              <li><button onClick={() => props.abrirRascunho(r.id)}><Icone nome="notas" tamanho={18} /><span class="t">{r.titulo || "Sem título"}</span><span class="q">{quandoFoi(r.alterado_em)}</span></button>
                <button class="mini" aria-label={`Apagar rascunho ${r.titulo}`} title="Apagar rascunho" onClick={() => props.apagarRascunho(r.id, r.titulo)}><Icone nome="lixeira" tamanho={15} /></button></li>
            )}
          </For>
        </ul>
      </Show>
      <h2 class="micro-label">Recentes</h2>
      <Show when={props.recentes.length} fallback={<p class="dica">Os documentos que você abrir ou salvar aparecem aqui.</p>}>
        <ul class="lista-docs">
          <For each={props.recentes}>
            {(r) => (
              <li><button onClick={() => props.carregar(r.caminho)} title={r.caminho}><Icone nome="notas" tamanho={18} /><span class="t">{nomeDoArquivo(r.caminho)}</span><span class="c">{r.caminho.replace(/[^\\/]+$/, "")}</span><span class="q">{quandoFoi(r.aberto_em)}</span></button></li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

function PedirPagina(props: { inicial: { cabecalho: string; rodape: string; numeroPagina: boolean }; aplicar: (v: { cabecalho: string; rodape: string; numeroPagina: boolean }) => void; fechar: () => void }) {
  let dlg: HTMLDialogElement | undefined;
  const [cab, setCab] = createSignal(props.inicial.cabecalho ?? "");
  const [rod, setRod] = createSignal(props.inicial.rodape ?? "");
  const [num, setNum] = createSignal(!!props.inicial.numeroPagina);
  onMount(() => dlg?.showModal());
  const ok = () => { dlg?.close(); props.aplicar({ cabecalho: cab().trim(), rodape: rod().trim(), numeroPagina: num() }); };
  return (
    <dialog ref={dlg} class="dlg-word card" onCancel={(e) => { e.preventDefault(); dlg?.close(); props.fechar(); }}>
      <h2>Cabeçalho e rodapé</h2>
      <p class="dica">Aparecem em todas as folhas, no PDF e no .docx.</p>
      <label class="campo-rotulo">Cabeçalho<input class="campo" aria-label="Cabeçalho" value={cab()} onInput={(e) => setCab(e.currentTarget.value)} ref={(el) => setTimeout(() => el.focus())} onKeyDown={(e) => e.key === "Enter" && ok()} /></label>
      <label class="campo-rotulo">Rodapé<input class="campo" aria-label="Rodapé" value={rod()} onInput={(e) => setRod(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && ok()} /></label>
      <label class="marcar"><input type="checkbox" aria-label="Número da página" checked={num()} onChange={(e) => setNum(e.currentTarget.checked)} /> Número da página no rodapé</label>
      <footer>
        <button class="botao fantasma" onClick={() => { dlg?.close(); props.fechar(); }}>Cancelar</button>
        <button class="botao primario" onClick={ok}>Aplicar</button>
      </footer>
    </dialog>
  );
}

function PedirTexto(props: { titulo: string; rotulo: string; inicial: string; botao: string; aplicar: (t: string) => void; fechar: () => void }) {
  let dlg: HTMLDialogElement | undefined;
  const [texto, setTexto] = createSignal(props.inicial);
  onMount(() => dlg?.showModal());
  const ok = () => { dlg?.close(); props.fechar(); props.aplicar(texto().trim()); };
  return (
    <dialog ref={dlg} class="dlg-word card" onCancel={(e) => { e.preventDefault(); dlg?.close(); props.fechar(); }}>
      <h2>{props.titulo}</h2>
      <textarea class="campo" rows={3} aria-label={props.rotulo} value={texto()} onInput={(e) => setTexto(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ok(); } }} ref={(el) => setTimeout(() => el.focus())} />
      <footer>
        <button class="botao fantasma" onClick={() => { dlg?.close(); props.fechar(); }}>Cancelar</button>
        <button class="botao primario" onClick={ok}>{props.botao}</button>
      </footer>
    </dialog>
  );
}

function PedirLink(props: { inicial: string; aplicar: (url: string) => void; fechar: () => void }) {
  let dlg: HTMLDialogElement | undefined;
  const [url, setUrl] = createSignal(props.inicial);
  onMount(() => dlg?.showModal());
  return (
    <dialog ref={dlg} class="dlg-word card" onCancel={(e) => { e.preventDefault(); dlg?.close(); props.fechar(); }}>
      <h2>Link</h2>
      <input class="campo" placeholder="https://…" aria-label="Endereço do link" value={url()} onInput={(e) => setUrl(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { dlg?.close(); props.aplicar(url().trim()); } }} ref={(el) => setTimeout(() => el.focus())} />
      <footer>
        <Show when={props.inicial}><button class="botao fantasma perigo" onClick={() => { dlg?.close(); props.aplicar(""); }}>Tirar link</button></Show>
        <span class="espaco" />
        <button class="botao fantasma" onClick={() => { dlg?.close(); props.fechar(); }}>Cancelar</button>
        <button class="botao primario" onClick={() => { dlg?.close(); props.aplicar(url().trim()); }}>Aplicar</button>
      </footer>
    </dialog>
  );
}