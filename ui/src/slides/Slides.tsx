import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { emit, listen } from "@tauri-apps/api/event";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { quandoFoi } from "../kit/tempo";
import { deBase64, nomeDoArquivo, paraBase64, semExtensao, wordApi } from "../word/api";
import { lerImagem, slidesApi } from "./api";
import Apresentar, { type Estado } from "./Apresentar";
import {
  ALTURA, LARGURA, LAYOUTS, TEMAS, caixaTexto, dentro, duplicarSlide, moverItem, mudarTabela, novaApresentacao, novaTabela, novoId, novoSlide, tema, tirarMarca, tituloDe, trocarLayout, marcar as marcarTrecho, tudoCom,
  type Animacao, type Marca, type Apresentacao, type Elemento, type EstiloTexto, type Fonte, type Layout, type Slide, type Tabela, type TipoForma, type Transicao,
} from "./modelo";
import { dePptx, paraPptx } from "./pptx";
import Vista, { selecaoTexto } from "./Vista";
import "@fontsource/roboto/400.css"; import "@fontsource/roboto/400-italic.css"; import "@fontsource/roboto/700.css"; import "@fontsource/roboto/700-italic.css";
import "@fontsource/roboto-serif/400.css"; import "@fontsource/roboto-serif/400-italic.css"; import "@fontsource/roboto-serif/700.css"; import "@fontsource/roboto-serif/700-italic.css";
import "@fontsource/roboto-mono/400.css"; import "@fontsource/roboto-mono/700.css";
import "../word/word.css";
import "./slides.css";

const ANIMACOES: [Animacao, string][] = [["nenhuma", "Sem animação"], ["aparecer", "Aparecer"], ["esmaecer", "Esmaecer"], ["subir", "Subir"], ["zoom", "Zoom"]];
const TRANSICOES: [Transicao, string][] = [["nenhuma", "Sem transição"], ["esmaecer", "Esmaecer"], ["empurrar", "Empurrar"], ["cobrir", "Cobrir"], ["zoom", "Zoom"]];
const FORMAS: [TipoForma, string][] = [["retangulo", "Retângulo"], ["arredondado", "Retângulo arredondado"], ["elipse", "Elipse"], ["seta", "Seta"], ["linha", "Linha"]];
const ALCAS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

type Aberta = { caminho: string | null; rascunho: string | null };

export default function Slides(props: { caminho: string | null }) {
  const [ap, setAp] = createSignal<Apresentacao | null>(null);
  const [aberta, setAberta] = createSignal<Aberta>({ caminho: null, rascunho: null });
  const [atual, setAtual] = createSignal(0);
  const [sel, setSel] = createSignal<string | null>(null);
  const [editando, setEditando] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal<"salvo" | "editando" | "salvando" | "erro">("salvo");
  const [aviso, setAviso] = createSignal("");
  const [faixa, setFaixa] = createSignal("");
  const [palco, setPalco] = createSignal({ w: 900, h: 520 });
  const [apresentando, setApresentando] = createSignal<{ inicio: number; apresentador: boolean } | null>(null);
  const [arrastandoSlide, setArrastandoSlide] = createSignal<number | null>(null);
  const [guias, setGuias] = createSignal<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [recentes, { refetch: recarregarRecentes }] = createResource(() => slidesApi.recentes().catch(() => []));
  const [rascunhos, { refetch: recarregarRascunhos }] = createResource(() => slidesApi.rascunhos().catch(() => []));
  let areaPalco!: HTMLDivElement;
  let entradaImagem!: HTMLInputElement;
  let espera: ReturnType<typeof setTimeout> | undefined;
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  let mudou = false;
  let deFora = false;
  let salvando: Promise<void> | null = null;
  let copiado: Elemento | null = null;
  const passado: Apresentacao[] = [];
  const futuro: Apresentacao[] = [];

  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 5000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e instanceof Error ? e.message : e)); } };
  const t = createMemo(() => tema(ap()?.tema ?? "claro"));
  const slide = createMemo(() => ap()?.slides[Math.min(atual(), (ap()?.slides.length ?? 1) - 1)]);
  const elSel = createMemo(() => slide()?.elementos.find((e) => e.id === sel()) ?? null);
  const escala = createMemo(() => Math.max(0.2, Math.min((palco().w - 48) / LARGURA, (palco().h - 48) / ALTURA)));

  // ---------- mudanças, desfazer e salvar ----------
  function guardarPasso() {
    const a = ap();
    if (!a) return;
    passado.push(a);
    if (passado.length > 100) passado.shift();
    futuro.length = 0;
  }
  function mudar(f: (a: Apresentacao) => Apresentacao, guardar = true) {
    const a = ap();
    if (!a) return;
    if (guardar) guardarPasso();
    setAp(f(a));
    marcar();
  }
  const mudarSlide = (f: (s: Slide) => Slide, guardar = true) => mudar((a) => ({ ...a, slides: a.slides.map((s, i) => (i === atual() ? f(s) : s)) }), guardar);
  const mudarEl = (id: string, f: Partial<Elemento> | ((e: Elemento) => Elemento), guardar = true) =>
    mudarSlide((s) => ({ ...s, elementos: s.elementos.map((e) => (e.id === id ? dentro(typeof f === "function" ? f(e) : ({ ...e, ...f } as Elemento)) : e)) }), guardar);
  const mudarEstilo = (m: Partial<EstiloTexto>) => {
    const e = elSel();
    if (e?.tipo !== "texto") return;
    const chaves = Object.keys(m) as (keyof EstiloTexto)[];
    const deMarca = (k: string): k is keyof Marca => ["negrito", "italico", "sublinhado", "cor"].includes(k);
    // com um pedaço selecionado na caixa aberta, negrito/itálico/sublinhado/cor valem só para ele
    const s = editando() === e.id ? selecaoTexto() : null;
    if (s && s[1] > s[0] && chaves.length === 1 && deMarca(chaves[0]) && m[chaves[0]] != null) {
      mudarEl(e.id, { trechos: marcarTrecho(e.texto, e.trechos, s[0], s[1], m as Marca) } as Partial<Elemento>);
      return;
    }
    let trechos = e.trechos;
    for (const k of chaves) if (deMarca(k)) trechos = tirarMarca(trechos, k);
    mudarEl(e.id, { estilo: { ...e.estilo, ...m }, trechos: trechos?.length ? trechos : undefined } as Partial<Elemento>);
  };
  /** Liga ou desliga negrito/itálico/sublinhado no pedaço selecionado (ou na caixa toda). */
  const alternar = (k: "negrito" | "italico" | "sublinhado") => {
    const e = elSel();
    if (e?.tipo !== "texto") return;
    const s = editando() === e.id ? selecaoTexto() : null;
    mudarEstilo({ [k]: s && s[1] > s[0] ? !tudoCom(e, s[0], s[1], k) : !e.estilo[k] });
  };
  function desfazer(refazer: boolean) {
    const de = refazer ? futuro : passado, para = refazer ? passado : futuro;
    const v = de.pop();
    if (!v || !ap()) return;
    para.push(ap()!);
    setAp(v);
    setEditando(null);
    if (atual() >= v.slides.length) setAtual(v.slides.length - 1);
    marcar();
  }
  function marcar() {
    mudou = true;
    setStatus("editando");
    clearTimeout(espera);
    espera = setTimeout(salvarAgora, 1000);
  }
  async function salvarAgora() {
    clearTimeout(espera);
    if (salvando) await salvando;
    const a = ap();
    if (!a || !mudou) return;
    mudou = false;
    setStatus("salvando");
    salvando = (async () => {
      try {
        const { caminho, rascunho } = aberta();
        if (caminho) {
          const copia = await wordApi.gravar(caminho, paraBase64(await paraPptx(a)), deFora);
          deFora = false;
          if (copia) avisar(`O arquivo original foi guardado como "${nomeDoArquivo(copia)}".`);
        } else if (rascunho) {
          await slidesApi.guardarRascunho(rascunho, JSON.stringify({ titulo: tituloDe(a), apresentacao: a }));
        }
        setStatus(mudou ? "editando" : "salvo");
      } catch (e) {
        mudou = true;
        setStatus("erro");
        avisar(`Não consegui salvar: ${e}`);
      }
    })();
    await salvando;
    salvando = null;
  }

  // ---------- abrir e salvar ----------
  function mostrar(a: Apresentacao, ab: Aberta, aviso = "") {
    setAp(a);
    setAberta(ab);
    setAtual(0);
    setSel(null);
    setEditando(null);
    passado.length = 0;
    futuro.length = 0;
    setFaixa(aviso);
    setStatus("salvo");
    mudou = false;
  }
  const abrir = (c: string) => tentar(async () => {
    await salvarAgora();
    const r = await dePptx(deBase64(await wordApi.ler(c)));
    deFora = !r.fiel;
    mostrar(r.apresentacao, { caminho: c, rascunho: null }, r.fiel ? "" : ["Este arquivo veio de outro programa: textos, imagens, formas e anotações entraram. Ao salvar, o original fica guardado ao lado.", ...r.avisos].join(" · "));
    await slidesApi.marcarRecente(c, tituloDe(r.apresentacao) || semExtensao(nomeDoArquivo(c)));
    recarregarRecentes();
  });
  const abrirArquivo = () => tentar(async () => {
    const c = await open({ filters: [{ name: "Apresentações", extensions: ["pptx"] }] });
    if (typeof c === "string") await abrir(c);
  });
  const nova = (temaId = "claro") => tentar(async () => {
    await salvarAgora();
    mostrar(novaApresentacao(temaId), { caminho: null, rascunho: novoId("r") });
    mudou = true;
    await salvarAgora();
  });
  const salvarComo = () => tentar(async () => {
    const a = ap();
    if (!a) return;
    const nome = aberta().caminho ? nomeDoArquivo(aberta().caminho!) : `${(tituloDe(a) || "Apresentação").replace(/[\\/:*?"<>|]/g, "")}.pptx`;
    const c = await save({ defaultPath: nome, filters: [{ name: "Apresentação", extensions: ["pptx"] }] });
    if (!c) return;
    await salvarComoEm(c);
  });
  async function salvarComoEm(c: string) {
    const a = ap()!;
    setStatus("salvando");
    await wordApi.gravar(c, paraBase64(await paraPptx(a)), false);
    const r = aberta().rascunho;
    if (r) await slidesApi.apagarRascunho(r);
    setAberta({ caminho: c, rascunho: null });
    deFora = false;
    mudou = false;
    setStatus("salvo");
    await slidesApi.marcarRecente(c, tituloDe(a) || semExtensao(nomeDoArquivo(c)));
    recarregarRascunhos();
    recarregarRecentes();
    avisar(`Salvo em ${nomeDoArquivo(c)}.`);
  }
  const exportarPdf = () => tentar(async () => {
    const a = ap();
    if (!a) return;
    const base = aberta().caminho ? semExtensao(nomeDoArquivo(aberta().caminho!)) : tituloDe(a) || "Apresentação";
    const c = await save({ defaultPath: `${base.replace(/[\\/:*?"<>|]/g, "")}.pdf`, filters: [{ name: "PDF", extensions: ["pdf"] }] });
    if (!c) return;
    avisar("Gerando o PDF…");
    const { paraPdf } = await import("./pdf");
    await wordApi.gravar(c, paraBase64(await paraPdf(a)), false);
    avisar(`PDF salvo em ${nomeDoArquivo(c)}.`);
  });
  const fechar = () => tentar(async () => { await salvarAgora(); setAp(null); recarregarRecentes(); recarregarRascunhos(); });

  // ---------- slides ----------
  const novoSlideAqui = (layout: Layout) => {
    mudar((a) => ({ ...a, slides: [...a.slides.slice(0, atual() + 1), novoSlide(layout), ...a.slides.slice(atual() + 1)] }));
    setAtual(atual() + 1);
    setSel(null);
  };
  const duplicarAqui = () => {
    const s = slide();
    if (!s) return;
    mudar((a) => ({ ...a, slides: [...a.slides.slice(0, atual() + 1), duplicarSlide(s), ...a.slides.slice(atual() + 1)] }));
    setAtual(atual() + 1);
  };
  const apagarSlide = (i: number) => {
    const a = ap();
    if (!a) return;
    if (a.slides.length === 1) { mudar((x) => ({ ...x, slides: [novoSlide("branco")] })); setAtual(0); return; }
    mudar((x) => ({ ...x, slides: x.slides.filter((_, j) => j !== i) }));
    setAtual(Math.max(0, Math.min(i, a.slides.length - 2)));
    setSel(null);
  };

  // ---------- elementos ----------
  const centro = (w: number, h: number) => ({ x: (LARGURA - w) / 2, y: (ALTURA - h) / 2, w, h });
  const inserir = (e: Elemento, editar = false) => {
    mudarSlide((s) => ({ ...s, elementos: [...s.elementos, e] }));
    setSel(e.id);
    setEditando(editar ? e.id : null);
  };
  const inserirTexto = () => { const c = centro(360, 80); inserir(caixaTexto("livre", c.x, c.y, c.w, c.h, "", { tamanho: 24 }), true); };
  const inserirForma = (f: TipoForma) => {
    const c = f === "linha" ? { ...centro(260, 0) } : centro(f === "seta" ? 220 : 200, f === "seta" ? 100 : 140);
    inserir({ id: novoId(), tipo: "forma", forma: f, ...c, preenchimento: f === "linha" ? null : t().destaque, borda: f === "linha" ? t().texto : null, espessura: 3, animacao: "nenhuma" });
  };
  const inserirImagem = async (arquivo: Blob) => {
    const img = await lerImagem(arquivo);
    const f = Math.min(1, 640 / img.w, 400 / img.h);
    inserir({ id: novoId(), tipo: "imagem", src: img.src, ...centro(Math.round(img.w * f), Math.round(img.h * f)), animacao: "nenhuma" });
  };
  const apagarEl = () => { const id = sel(); if (!id) return; mudarSlide((s) => ({ ...s, elementos: s.elementos.filter((e) => e.id !== id) })); setSel(null); setEditando(null); };
  const ordem = (frente: boolean) => {
    const id = sel();
    if (!id) return;
    mudarSlide((s) => { const e = s.elementos.find((x) => x.id === id)!; const resto = s.elementos.filter((x) => x.id !== id); return { ...s, elementos: frente ? [...resto, e] : [e, ...resto] }; });
  };
  /** Põe a caixa na borda ou no centro do slide. */
  const alinharNoSlide = (onde: "esq" | "centro" | "dir" | "topo" | "meio" | "base") => {
    const e = elSel();
    if (!e) return;
    const x = onde === "esq" ? 0 : onde === "centro" ? (LARGURA - e.w) / 2 : onde === "dir" ? LARGURA - e.w : e.x;
    const y = onde === "topo" ? 0 : onde === "meio" ? (ALTURA - e.h) / 2 : onde === "base" ? ALTURA - e.h : e.y;
    mudarEl(e.id, { x: Math.round(x), y: Math.round(y) });
  };
  // ---------- copiar formatação ----------
  const [pincel, setPincel] = createSignal<Elemento | null>(null);
  /** Leva a aparência de `de` para `para` (só o que faz sentido entre os dois tipos). */
  const aplicarFormato = (de: Elemento, para: Elemento): Elemento => {
    if (de.tipo === "texto" && para.tipo === "texto") return { ...para, estilo: { ...de.estilo }, fundo: de.fundo, trechos: undefined };
    if (de.tipo === "forma" && para.tipo === "forma") return { ...para, preenchimento: de.preenchimento, borda: de.borda, espessura: de.espessura };
    if (de.tipo === "tabela" && para.tipo === "tabela") return { ...para, tamanho: de.tamanho, cabecalho: de.cabecalho };
    return { ...para, animacao: de.animacao };
  };
  const colarEl = (e: Elemento) => inserir({ ...structuredClone(e), id: novoId(), x: e.x + 20, y: e.y + 20 });
  const inserirTabela = (v: string) => { const [l, c] = v.split("x").map(Number); inserir(novaTabela(l, c, 80, 140, 800)); };
  const mudarTab = (f: (t: Tabela) => Tabela) => { const e = elSel(); if (e?.tipo === "tabela") mudarEl(e.id, f(e)); };

  /** Encaixa a caixa nas bordas e no centro do slide e das outras caixas (até 6 px). */
  function encaixar(id: string, x: number, y: number, w: number, h: number) {
    const alvosV = [0, LARGURA / 2, LARGURA], alvosH = [0, ALTURA / 2, ALTURA];
    for (const o of slide()!.elementos) if (o.id !== id) { alvosV.push(o.x, o.x + o.w / 2, o.x + o.w); alvosH.push(o.y, o.y + o.h / 2, o.y + o.h); }
    const lim = 6 / escala() * 0.75;
    const melhor = (pos: number[], alvos: number[]) => {
      let m: { d: number; a: number } | null = null;
      for (const p of pos) for (const a of alvos) { const d = a - p; if (Math.abs(d) <= lim && (!m || Math.abs(d) < Math.abs(m.d))) m = { d, a }; }
      return m;
    };
    const mv = melhor([x, x + w / 2, x + w], alvosV), mh = melhor([y, y + h / 2, y + h], alvosH);
    setGuias({ v: mv ? [mv.a] : [], h: mh ? [mh.a] : [] });
    return { x: x + (mv?.d ?? 0), y: y + (mh?.d ?? 0) };
  }

  // ---------- arrastar e redimensionar ----------
  function arrastar(ev: MouseEvent, id: string, alca?: (typeof ALCAS)[number] | "giro") {
    if (ev.button !== 0 || !slide()) return;
    if (editando() === id) return;
    const molde = pincel();
    if (molde && !alca && molde.id !== id) {
      ev.preventDefault();
      setPincel(null);
      mudarEl(id, (el) => aplicarFormato(molde, el));
      setSel(id);
      return;
    }
    ev.preventDefault();
    ev.stopPropagation();
    if (editando()) setEditando(null);
    setSel(id);
    areaPalco.focus();
    const e0 = slide()!.elementos.find((e) => e.id === id)!;
    const mx = ev.clientX, my = ev.clientY;
    let guardou = false;
    const mover = (m: MouseEvent) => {
      const dx = (m.clientX - mx) / escala(), dy = (m.clientY - my) / escala();
      if (!guardou && Math.abs(dx) + Math.abs(dy) < 2) return;
      if (!guardou) { guardarPasso(); guardou = true; }
      let { x, y, w, h } = e0;
      if (alca === "giro") {
        const r = areaPalco.querySelector(".moldura")!.getBoundingClientRect();
        const cx = r.left + (e0.x + e0.w / 2) * escala(), cy = r.top + (e0.y + e0.h / 2) * escala();
        let g = Math.round((Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI + 90);
        if (m.shiftKey) g = Math.round(g / 15) * 15;
        g = ((g % 360) + 360) % 360;
        mudarEl(id, { giro: g > 357 || g < 3 ? 0 : g }, false);
        return;
      }
      if (!alca) { x += dx; y += dy; if (!m.altKey) ({ x, y } = encaixar(id, x, y, w, h)); }
      else {
        if (alca.includes("e")) w = Math.max(10, e0.w + dx);
        if (alca.includes("s")) h = Math.max(e0.tipo === "forma" && e0.forma === "linha" ? 0 : 10, e0.h + dy);
        if (alca.includes("w")) { w = Math.max(10, e0.w - dx); x = e0.x + e0.w - w; }
        if (alca.includes("n")) { h = Math.max(10, e0.h - dy); y = e0.y + e0.h - h; }
        if (m.shiftKey && e0.tipo === "imagem" && alca.length === 2) { h = w * (e0.h / e0.w); if (alca.includes("n")) y = e0.y + e0.h - h; }
      }
      mudarEl(id, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }, false);
    };
    const soltar = () => { setGuias({ v: [], h: [] }); window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltar); };
    window.addEventListener("mousemove", mover);
    window.addEventListener("mouseup", soltar);
  }
  const editar = (id: string) => {
    const e = slide()?.elementos.find((x) => x.id === id);
    if (e?.tipo !== "texto" && e?.tipo !== "tabela") return;
    guardarPasso();
    setSel(id);
    setEditando(id);
  };
  // ---------- teclado e colar ----------
  const atalho = (ev: KeyboardEvent) => {
    if (apresentando()) return;
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key.toLowerCase();
    const fazer = (f: () => void) => { ev.preventDefault(); f(); };
    if (mod && k === "s" && ev.shiftKey) return fazer(salvarComo);
    if (mod && k === "s") return fazer(() => { mudou = true; aberta().caminho ? salvarAgora() : salvarComo(); });
    if (mod && k === "o") return fazer(abrirArquivo);
    if (mod && k === "p" && ap()) return fazer(exportarPdf);
    if (ev.key === "F5" && ap()) return fazer(() => apresentar(false, ev.shiftKey ? atual() : 0));
    if (!ap()) { if (mod && k === "n") fazer(() => nova()); return; }
    const alvo = ev.target as HTMLElement;
    const digitando = alvo.tagName === "TEXTAREA" || alvo.tagName === "INPUT" || alvo.tagName === "SELECT" || alvo.isContentEditable;
    if (ev.key === "Escape") return fazer(() => { if (pincel()) setPincel(null); else if (editando()) setEditando(null); else setSel(null); areaPalco.focus(); });
    if (digitando) return;
    if (mod && k === "z") return fazer(() => desfazer(ev.shiftKey));
    if (mod && k === "y") return fazer(() => desfazer(true));
    if (mod && k === "m") return fazer(() => novoSlideAqui("conteudo"));
    const e = elSel();
    if (e) {
      if (ev.key === "Delete" || ev.key === "Backspace") return fazer(apagarEl);
      if (mod && k === "d") return fazer(() => colarEl(e));
      if (mod && k === "c") return fazer(() => { copiado = structuredClone(e); });
      if (mod && k === "x") return fazer(() => { copiado = structuredClone(e); apagarEl(); });
      if (mod && k === "b") return fazer(() => alternar("negrito"));
      if (mod && k === "i") return fazer(() => alternar("italico"));
      if (mod && k === "u") return fazer(() => alternar("sublinhado"));
      const passo = ev.shiftKey ? 10 : 1;
      const d = ({ ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] } as Record<string, number[]>)[ev.key];
      if (d) return fazer(() => mudarEl(e.id, { x: e.x + d[0], y: e.y + d[1] }));
      if (ev.key === "Enter" || ev.key === "F2") return fazer(() => editar(e.id));
    } else {
      if (["ArrowDown", "ArrowRight", "PageDown"].includes(ev.key)) return fazer(() => setAtual(Math.min(atual() + 1, ap()!.slides.length - 1)));
      if (["ArrowUp", "ArrowLeft", "PageUp"].includes(ev.key)) return fazer(() => setAtual(Math.max(0, atual() - 1)));
    }
  };
  const aoColar = async (ev: ClipboardEvent) => {
    if (!ap() || apresentando()) return;
    const alvo = ev.target as HTMLElement;
    if (alvo.tagName === "TEXTAREA" || alvo.tagName === "INPUT") return;
    const img = [...(ev.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
    if (img) { ev.preventDefault(); await tentar(() => inserirImagem(img)); return; }
    if (copiado) { ev.preventDefault(); colarEl(copiado); return; }
    const texto = ev.clipboardData?.getData("text/plain");
    if (texto?.trim()) { ev.preventDefault(); const c = centro(480, 120); inserir(caixaTexto("livre", c.x, c.y, c.w, c.h, texto.trim(), { tamanho: 20 })); }
  };
  // ao voltar de outro programa, o que vale é a área de transferência de fora
  const aoCopiarFora = () => { copiado = null; };

  // ---------- apresentar (e a janela da plateia) ----------
  let estadoPlateia: Estado | null = null;
  async function apresentar(apresentador: boolean, inicio = atual()) {
    await salvarAgora();
    setSel(null);
    setEditando(null);
    if (!apresentador && dentroDoApp) await getCurrentWebviewWindow().setFullscreen(true).catch(() => {});
    if (apresentador && dentroDoApp) {
      const outra = await slidesApi.plateia(true).catch(() => false);
      if (!outra) avisar("Não achei um segundo monitor: o modo apresentador fica só nesta tela, bom para ensaiar.");
    }
    estadoPlateia = null;
    setApresentando({ inicio, apresentador });
  }
  async function sairDaApresentacao() {
    setApresentando(null);
    if (dentroDoApp) {
      await getCurrentWebviewWindow().setFullscreen(false).catch(() => {});
      await slidesApi.plateia(false).catch(() => {});
    }
    areaPalco?.focus();
  }
  const aoMudarApresentacao = (e: Estado) => {
    estadoPlateia = e;
    if (dentroDoApp && apresentando()?.apresentador) emit("slides-estado", e);
  };
  const teclasDaPlateia = (f: (k: string) => void) => {
    if (!dentroDoApp) return () => {};
    let parar: (() => void) | undefined;
    listen<string>("slides-tecla", (e) => f(e.payload)).then((p) => (parar = p));
    return () => parar?.();
  };

  onMount(async () => {
    window.addEventListener("keydown", atalho);
    document.addEventListener("paste", aoColar);
    window.addEventListener("blur", aoCopiarFora);
    if (props.caminho) abrir(props.caminho);
    if (localStorage.getItem("open-office-e2e") === "1") {
      (window as any).__slides = {
        pdf: async (c: string) => { const { paraPdf } = await import("./pdf"); await wordApi.gravar(c, paraBase64(await paraPdf(ap()!)), false); },
        salvarComo: (c: string) => salvarComoEm(c),
        estado: () => ({ slides: ap()?.slides.length ?? 0, atual: atual(), titulo: ap() ? tituloDe(ap()!) : "" }),
      };
    }
    if (!dentroDoApp) return;
    const j = getCurrentWebviewWindow();
    const p1 = await j.listen<{ caminho?: string }>("abrir-item", (e) => e.payload.caminho && abrir(e.payload.caminho));
    const p2 = await j.onCloseRequested(async () => { await salvarAgora(); await slidesApi.plateia(false).catch(() => {}); });
    const p3 = await listen("slides-pedir", () => {
      if (!ap() || !apresentando()) return;
      emit("slides-apresentacao", ap());
      emit("slides-estado", estadoPlateia ?? { indice: apresentando()!.inicio, passo: 0, preto: false, fim: false });
    });
    onCleanup(() => { p1(); p2(); p3(); });
  });
  onCleanup(() => { window.removeEventListener("keydown", atalho); document.removeEventListener("paste", aoColar); window.removeEventListener("blur", aoCopiarFora); });
  const observarPalco = (el: HTMLDivElement) => {
    areaPalco = el;
    const ro = new ResizeObserver(() => setPalco({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    onCleanup(() => ro.disconnect());
  };

  const B = (p: { t: string; titulo: string; ligado?: boolean; fazer: () => void; classe?: string }) => (
    <button class={`ferr ${p.classe ?? ""}`} classList={{ ligado: !!p.ligado }} title={p.titulo} aria-label={p.titulo} aria-pressed={p.ligado} onMouseDown={(e) => e.preventDefault()} onClick={p.fazer}>{p.t}</button>
  );
  const Menu = (p: { rotulo: string; titulo: string; opcoes: [string, string][]; fazer: (v: string) => void; classe?: string }) => (
    <select class={`campo ${p.classe ?? ""}`} aria-label={p.titulo} title={p.titulo} value="" onChange={(e) => { const v = e.currentTarget.value; e.currentTarget.value = ""; if (v) p.fazer(v); }}>
      <option value="" disabled>{p.rotulo}</option>
      <For each={p.opcoes}>{([v, n]) => <option value={v}>{n}</option>}</For>
    </select>
  );
  const texto = () => { const e = elSel(); return e?.tipo === "texto" ? e : null; };
  const forma = () => { const e = elSel(); return e?.tipo === "forma" ? e : null; };
  const tabela = () => { const e = elSel(); return e?.tipo === "tabela" ? e : null; };
  return (
    <div class="slides">
      <Show when={apresentando() && ap()}>
        <Apresentar apresentacao={ap()!} inicio={apresentando()!.inicio} apresentador={apresentando()!.apresentador} aoSair={sairDaApresentacao} aoMudar={aoMudarApresentacao} teclas={teclasDaPlateia} />
      </Show>
      <Show when={ap()} fallback={
        <div class="inicio-slides">
          <div class="marca-slides"><Icone nome="quadro" tamanho={22} /> <h1>Open Slides</h1></div>
          <h2 class="micro-label">Começar com um tema</h2>
          <div class="temas-inicio">
            <For each={TEMAS}>{(tm) => (
              <button class="cartao-tema" onClick={() => nova(tm.id)} title={`Apresentação nova com o tema ${tm.nome}`}>
                <span class="amostra" style={{ background: tm.fundo, color: tm.texto, "font-family": tm.titulo === "Roboto Serif" ? "'Roboto Serif', serif" : tm.titulo === "Roboto Mono" ? "'Roboto Mono', monospace" : "Roboto, sans-serif" }}>
                  <b>Aa</b><i style={{ background: tm.destaque }} />
                </span>
                <span>{tm.nome}</span>
              </button>
            )}</For>
            <button class="cartao-tema" onClick={abrirArquivo}><span class="amostra abrir"><Icone nome="pasta" tamanho={26} /></span><span>Abrir .pptx</span></button>
          </div>
          <Show when={(rascunhos() ?? []).length}>
            <h2 class="micro-label">Rascunhos</h2>
            <ul class="lista-docs">
              <For each={rascunhos()}>{(r) => (
                <li><button onClick={() => tentar(async () => { const j = JSON.parse(await slidesApi.lerRascunho(r.id)); mostrar(j.apresentacao, { caminho: null, rascunho: r.id }); })}><Icone nome="quadro" tamanho={18} /><span class="t">{r.titulo || "Apresentação sem título"}</span><span class="c" /><span class="q">{quandoFoi(r.alterado_em)}</span></button>
                  <button class="mini" aria-label={`Apagar rascunho ${r.titulo}`} onClick={() => tentar(async () => { if (await ask("Apagar este rascunho? Não dá para desfazer.", { title: "Apagar rascunho?", kind: "warning", okLabel: "Apagar", cancelLabel: "Cancelar" })) { await slidesApi.apagarRascunho(r.id); recarregarRascunhos(); } })}><Icone nome="lixeira" tamanho={15} /></button></li>
              )}</For>
            </ul>
          </Show>
          <h2 class="micro-label">Recentes</h2>
          <Show when={(recentes() ?? []).length} fallback={<p class="dica">As apresentações que você abrir ou salvar aparecem aqui.</p>}>
            <ul class="lista-docs">
              <For each={recentes()}>{(r) => (
                <li><button onClick={() => abrir(r.caminho)} title={r.caminho}><Icone nome="quadro" tamanho={18} /><span class="t">{nomeDoArquivo(r.caminho)}</span><span class="c">{r.caminho.replace(/[^\\/]+$/, "")}</span><span class="q">{quandoFoi(r.aberto_em)}</span></button></li>
              )}</For>
            </ul>
          </Show>
        </div>
      }>
        <header class="topo-slides">
          <button class="icone-botao" title="Voltar para o início" aria-label="Voltar para o início" onClick={fechar}><Icone nome="voltar" tamanho={18} /></button>
          <div class="nome-doc">
            <b>{aberta().caminho ? nomeDoArquivo(aberta().caminho!) : tituloDe(ap()!) || "Apresentação sem título"}</b>
            <span class="onde">{aberta().caminho ?? "Rascunho: ainda não foi salva num arquivo"}</span>
          </div>
          <button class="botao" onClick={abrirArquivo}><Icone nome="pasta" tamanho={16} /> Abrir</button>
          <button class="botao" onClick={exportarPdf}><Icone nome="exportar" tamanho={16} /> PDF</button>
          <button class="botao" onClick={salvarComo}>{aberta().caminho ? "Salvar como" : "Salvar"}</button>
          <button class="botao" onClick={() => apresentar(true)} title="Slide atual, próximo, anotações e cronômetro; a plateia vê no outro monitor">Modo apresentador</button>
          <button class="botao primario" onClick={() => apresentar(false, 0)} title="Apresentar do começo (F5)">▶ Apresentar</button>
        </header>
        <div class="ferramentas" role="toolbar" aria-label="Ferramentas">
          <B t="↶" titulo="Desfazer (Ctrl+Z)" fazer={() => desfazer(false)} />
          <B t="↷" titulo="Refazer (Ctrl+Y)" fazer={() => desfazer(true)} />
          <span class="sep" />
          <Menu rotulo="+ Slide" titulo="Novo slide" opcoes={LAYOUTS} fazer={(v) => novoSlideAqui(v as Layout)} />
          <B t="T" classe="b" titulo="Caixa de texto" fazer={inserirTexto} />
          <B t="▣" titulo="Imagem" fazer={() => entradaImagem.click()} />
          <Menu rotulo="Forma" titulo="Inserir forma" opcoes={FORMAS} fazer={(v) => inserirForma(v as TipoForma)} />
          <Menu rotulo="Tabela" titulo="Inserir tabela" opcoes={[["2x2", "2 × 2"], ["3x3", "3 × 3"], ["4x3", "4 linhas × 3 colunas"], ["5x4", "5 linhas × 4 colunas"], ["6x5", "6 linhas × 5 colunas"]]} fazer={inserirTabela} />
          <input ref={entradaImagem} type="file" accept="image/*" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) tentar(() => inserirImagem(f)); }} />
          <span class="sep" />
          <Show when={!elSel()}>
            <select class="campo" aria-label="Layout do slide" title="Layout do slide" value={slide()?.layout} onChange={(e) => mudarSlide((s) => trocarLayout(s, e.currentTarget.value as Layout))}>
              <For each={LAYOUTS}>{([v, n]) => <option value={v}>{n}</option>}</For>
            </select>
            <select class="campo" aria-label="Tema" title="Tema da apresentação" value={ap()!.tema} onChange={(e) => mudar((a) => ({ ...a, tema: e.currentTarget.value }))}>
              <For each={TEMAS}>{(tm) => <option value={tm.id}>Tema: {tm.nome}</option>}</For>
            </select>
            <label class="ferr cor" title="Fundo do slide"><span class="balde" style={{ "border-color": slide()?.fundo ?? t().fundo }}>▧</span><input type="color" aria-label="Fundo do slide" value={slide()?.fundo ?? t().fundo} onChange={(e) => mudarSlide((s) => ({ ...s, fundo: e.currentTarget.value }))} /></label>
            <Show when={slide()?.fundo}><B t="⊘" titulo="Fundo do tema" fazer={() => mudarSlide((s) => ({ ...s, fundo: null }))} /></Show>
            <select class="campo" aria-label="Transição" title="Transição ao entrar neste slide" value={slide()?.transicao} onChange={(e) => mudarSlide((s) => ({ ...s, transicao: e.currentTarget.value as Transicao }))}>
              <For each={TRANSICOES}>{([v, n]) => <option value={v}>{n}</option>}</For>
            </select>
          </Show>
          <Show when={texto()}>{(x) => <>
            <select class="campo fonte" aria-label="Fonte" value={x().estilo.fonte ?? ""} onChange={(ev) => mudarEstilo({ fonte: (ev.currentTarget.value || null) as Fonte | null })}>
              <option value="">Fonte do tema</option><option value="Roboto">Roboto</option><option value="Roboto Serif">Roboto Serif</option><option value="Roboto Mono">Roboto Mono</option>
            </select>
            <input class="campo tamanho" type="number" min="6" max="200" aria-label="Tamanho da letra" value={x().estilo.tamanho} onChange={(ev) => mudarEstilo({ tamanho: Math.max(6, Math.min(200, Number(ev.currentTarget.value) || 20)) })} />
            <B t="N" classe="b" titulo="Negrito (Ctrl+B)" ligado={x().estilo.negrito} fazer={() => alternar("negrito")} />
            <B t="I" classe="i" titulo="Itálico (Ctrl+I)" ligado={x().estilo.italico} fazer={() => alternar("italico")} />
            <B t="S" classe="u" titulo="Sublinhado (Ctrl+U)" ligado={x().estilo.sublinhado} fazer={() => alternar("sublinhado")} />
            <label class="ferr cor" title="Cor do texto"><span style={{ "border-color": x().estilo.cor ?? t().texto }}>A</span><input type="color" aria-label="Cor do texto" value={x().estilo.cor ?? t().texto} onChange={(ev) => mudarEstilo({ cor: ev.currentTarget.value })} /></label>
            <B t="⇤" titulo="Alinhar à esquerda" ligado={x().estilo.alinhar === "esquerda"} fazer={() => mudarEstilo({ alinhar: "esquerda" })} />
            <B t="↔" titulo="Centralizar" ligado={x().estilo.alinhar === "centro"} fazer={() => mudarEstilo({ alinhar: "centro" })} />
            <B t="⇥" titulo="Alinhar à direita" ligado={x().estilo.alinhar === "direita"} fazer={() => mudarEstilo({ alinhar: "direita" })} />
            <B t="•" titulo="Marcadores" ligado={x().estilo.marcadores} fazer={() => mudarEstilo({ marcadores: !x().estilo.marcadores })} />
            <select class="campo" aria-label="Posição na caixa" value={x().estilo.vertical} onChange={(ev) => mudarEstilo({ vertical: ev.currentTarget.value as EstiloTexto["vertical"] })}>
              <option value="topo">No topo</option><option value="meio">No meio</option><option value="base">Embaixo</option>
            </select>
            <label class="ferr cor" title="Fundo da caixa"><span class="balde" style={{ "border-color": x().fundo ?? "transparent" }}>▧</span><input type="color" aria-label="Fundo da caixa" value={x().fundo ?? "#ffffff"} onChange={(ev) => mudarEl(x().id, { fundo: ev.currentTarget.value } as Partial<Elemento>)} /></label>
          </>}</Show>
          <Show when={forma()}>{(x) => <>
            <Show when={x().forma !== "linha"}>
              <label class="ferr cor" title="Preenchimento"><span class="balde" style={{ "border-color": x().preenchimento ?? "transparent" }}>▧</span><input type="color" aria-label="Preenchimento" value={x().preenchimento ?? "#ffffff"} onChange={(ev) => mudarEl(x().id, { preenchimento: ev.currentTarget.value } as Partial<Elemento>)} /></label>
              <B t="⊘" titulo="Sem preenchimento" fazer={() => mudarEl(x().id, { preenchimento: null } as Partial<Elemento>)} />
            </Show>
            <label class="ferr cor" title="Cor da borda"><span style={{ "border-color": x().borda ?? "transparent" }}>▢</span><input type="color" aria-label="Cor da borda" value={x().borda ?? "#000000"} onChange={(ev) => mudarEl(x().id, { borda: ev.currentTarget.value } as Partial<Elemento>)} /></label>
            <input class="campo tamanho" type="number" min="0" max="40" aria-label="Espessura da borda" title="Espessura da borda" value={x().espessura} onChange={(ev) => mudarEl(x().id, { espessura: Math.max(0, Number(ev.currentTarget.value) || 0) } as Partial<Elemento>)} />
          </>}</Show>
          <Show when={tabela()}>{(x) => <>
            <input class="campo tamanho" type="number" min="6" max="72" aria-label="Tamanho da letra da tabela" title="Tamanho da letra" value={x().tamanho} onChange={(ev) => mudarTab((t) => ({ ...t, tamanho: Math.max(6, Math.min(72, Number(ev.currentTarget.value) || 16)) }))} />
            <B t="▤" titulo="Primeira linha como cabeçalho" ligado={x().cabecalho} fazer={() => mudarTab((t) => ({ ...t, cabecalho: !t.cabecalho }))} />
            <B t="+≡" titulo="Linha a mais no fim" fazer={() => mudarTab((t) => mudarTabela(t, false, t.celulas.length, 1))} />
            <B t="−≡" titulo="Tirar a última linha" fazer={() => mudarTab((t) => mudarTabela(t, false, t.celulas.length - 1, -1))} />
            <B t="+⦀" titulo="Coluna a mais no fim" fazer={() => mudarTab((t) => mudarTabela(t, true, t.celulas[0].length, 1))} />
            <B t="−⦀" titulo="Tirar a última coluna" fazer={() => mudarTab((t) => mudarTabela(t, true, t.celulas[0].length - 1, -1))} />
          </>}</Show>
          <Show when={elSel()}>{(e) => <>
            <span class="sep" />
            <label class="giro-campo" title="Girar (graus). Arraste a bolinha de cima; com Shift vai de 15 em 15.">⟳<input class="campo tamanho" type="number" min="-360" max="360" aria-label="Girar em graus" value={e().giro ?? 0} onChange={(ev) => mudarEl(e().id, { giro: ((Number(ev.currentTarget.value) || 0) % 360 + 360) % 360 })} /></label>
            <select class="campo" aria-label="Animação" title="Animação de entrada (um clique cada)" value={e().animacao} onChange={(ev) => mudarEl(e().id, { animacao: ev.currentTarget.value as Animacao })}>
              <For each={ANIMACOES}>{([v, n]) => <option value={v}>{n}</option>}</For>
            </select>
            <B t="🖌" titulo={pincel() ? "Clique na caixa que vai receber a formatação (Esc cancela)" : "Copiar formatação para outra caixa"} ligado={!!pincel()} fazer={() => setPincel(pincel() ? null : structuredClone(e()))} />
            <select class="campo" aria-label="Alinhar no slide" value="" onChange={(ev) => { const v = ev.currentTarget.value; ev.currentTarget.value = ""; if (v) alinharNoSlide(v as "esq"); }}>
              <option value="" disabled>Alinhar no slide…</option>
              <option value="esq">À esquerda</option><option value="centro">No centro (horizontal)</option><option value="dir">À direita</option>
              <option value="topo">No topo</option><option value="meio">No meio (vertical)</option><option value="base">Embaixo</option>
            </select>
            <B t="⬆" titulo="Trazer para a frente" fazer={() => ordem(true)} />
            <B t="⬇" titulo="Mandar para trás" fazer={() => ordem(false)} />
            <B t="⧉" titulo="Duplicar (Ctrl+D)" fazer={() => colarEl(e())} />
            <B t="✕" titulo="Apagar (Delete)" fazer={apagarEl} />
          </>}</Show>
        </div>
        <Show when={faixa()}><div class="faixa-word">{faixa()} <button class="mini" aria-label="Fechar aviso" onClick={() => setFaixa("")}><Icone nome="fechar" tamanho={14} /></button></div></Show>
        <div class="corpo-slides">
          <nav class="lista-slides" aria-label="Slides">
            <For each={ap()!.slides}>{(s, i) => (
              <div class="mini-slide" classList={{ ativo: i() === atual(), alvo: arrastandoSlide() !== null && arrastandoSlide() !== i() }} draggable={true}
                onDragStart={(e) => { setArrastandoSlide(i()); e.dataTransfer!.effectAllowed = "move"; }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); const de = arrastandoSlide(); setArrastandoSlide(null); if (de !== null && de !== i()) { mudar((a) => ({ ...a, slides: moverItem(a.slides, de, i()) })); setAtual(i()); } }}
                onDragEnd={() => setArrastandoSlide(null)}>
                <span class="num">{i() + 1}</span>
                <button class="quadro-mini" aria-label={`Slide ${i() + 1}`} onClick={() => { setAtual(i()); setSel(null); setEditando(null); }}>
                  <Vista slide={s} tema={t()} escala={0.17} />
                </button>
                <Show when={i() === atual()}>
                  <div class="acoes-mini">
                    <button class="mini" title="Duplicar slide" aria-label="Duplicar slide" onClick={duplicarAqui}>⧉</button>
                    <button class="mini" title="Apagar slide" aria-label="Apagar slide" onClick={() => apagarSlide(i())}><Icone nome="lixeira" tamanho={13} /></button>
                  </div>
                </Show>
              </div>
            )}</For>
            <button class="novo-slide" onClick={() => novoSlideAqui("conteudo")}><Icone nome="mais" tamanho={16} /> Novo slide</button>
          </nav>
          <div class="centro-slides">
            <div class="palco-edicao" classList={{ pincel: !!pincel() }} ref={observarPalco} tabIndex={0} onMouseDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains("folha-slide")) { setSel(null); setEditando(null); areaPalco.focus(); } }}>
              <Show when={slide()}>{(s) => (
                <div class="moldura" style={{ width: `${LARGURA * escala()}px`, height: `${ALTURA * escala()}px` }}>
                  <Vista slide={s()} tema={t()} escala={escala()} dicas editando={editando()}
                    aoEditar={(tx, tr) => editando() && mudarEl(editando()!, { texto: tx, trechos: tr.length ? tr : undefined } as Partial<Elemento>, false)}
                    aoAtalho={(k) => alternar(k === "b" ? "negrito" : k === "i" ? "italico" : "sublinhado")}
                    aoApertar={(ev, id) => arrastar(ev, id)} aoDuplo={editar}
                    aoEditarCelula={(l, c, tx) => { const id = editando(); if (id) mudarEl(id, (el) => el.tipo === "tabela" ? { ...el, celulas: el.celulas.map((li, i) => i === l ? li.map((v, j) => (j === c ? tx : v)) : li) } : el, false); }} />
                  <For each={guias().v}>{(x) => <div class="guia v" style={{ left: `${x * escala()}px` }} />}</For>
                  <For each={guias().h}>{(y) => <div class="guia h" style={{ top: `${y * escala()}px` }} />}</For>
                  <Show when={elSel()}>{(e) => (
                    <div class="caixa-sel" classList={{ editando: editando() === e().id }} style={{ left: `${e().x * escala()}px`, top: `${e().y * escala()}px`, width: `${e().w * escala()}px`, height: `${e().h * escala()}px`, transform: e().giro ? `rotate(${e().giro}deg)` : undefined }}>
                      <Show when={editando() !== e().id}>
                        <For each={ALCAS}>{(a) => <span class={`alca ${a}`} onMouseDown={(ev) => arrastar(ev, e().id, a)} />}</For>
                        <span class="alca giro" title="Girar" onMouseDown={(ev) => arrastar(ev, e().id, "giro")} />
                      </Show>
                    </div>
                  )}</Show>
                </div>
              )}</Show>
            </div>
            <textarea class="notas-slide" placeholder="Anotações do apresentador (só você vê, no modo apresentador)" aria-label="Anotações do slide" value={slide()?.notas ?? ""}
              onFocus={() => guardarPasso()} onInput={(e) => mudarSlide((s) => ({ ...s, notas: e.currentTarget.value }), false)} />
          </div>
        </div>
        <footer class="rodape-slides">
          <span>Slide {atual() + 1} de {ap()!.slides.length}</span>
          <span class="espaco" />
          <span class="status-slides" classList={{ erro: status() === "erro" }}>{{ salvo: aberta().caminho ? "Salvo" : "Rascunho salvo", editando: "Editando…", salvando: "Salvando…", erro: "Não salvo" }[status()]}</span>
        </footer>
      </Show>
      <Show when={aviso()}><div class="aviso-slides" role="status">{aviso()}</div></Show>
    </div>
  );
}