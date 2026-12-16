import { For, Show, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js";
import { excelApi, type Estilo, type Janela, type Visivel } from "./api";
import FiltroMenu from "./FiltroMenu";
import { ALTURA, Colunas, Linhas, MAX_COLUNAS, MAX_LINHAS, aceitaReferencia, area, letras, nome } from "./enderecos";
import Graficos from "./Graficos";

export type Sel = { a: [number, number]; b: [number, number] };
export type Edicao = { texto: string; naBarra: boolean };

const CABECALHO_LINHA = 48;
let regua: CanvasRenderingContext2D | null = null;
/** Número que não cabe na coluna aparece como ### (como em toda planilha), em vez de cortado. */
function caber(texto: string, tipo: Visivel["tipo"], largura: number, negrito: boolean): string {
  if (tipo !== "num" || !texto) return texto;
  regua ??= document.createElement("canvas").getContext("2d");
  if (!regua) return texto;
  regua.font = `${negrito ? 700 : 400} 14px Roboto, sans-serif`;
  if (regua.measureText(texto).width <= largura - 10) return texto;
  return "#".repeat(Math.max(1, Math.floor((largura - 10) / regua.measureText("#").width)));
}
const CABECALHO_COLUNA = 24;

/** CSS de cada estilo (cor, fundo, negrito…). */
function css(e: Estilo | undefined, tipo: Visivel["tipo"]): Record<string, string> {
  const s: Record<string, string> = {};
  if (!e) return s;
  if (e.negrito) s["font-weight"] = "700";
  if (e.italico) s["font-style"] = "italic";
  if (e.sublinhado) s["text-decoration"] = "underline";
  if (e.cor) s.color = e.cor;
  if (e.fundo) s.background = e.fundo;
  const al = e.alinhar ?? (tipo === "num" ? "direita" : tipo === "bool" || tipo === "erro" ? "centro" : "esquerda");
  s["justify-content"] = al === "direita" ? "flex-end" : al === "centro" ? "center" : "flex-start";
  s["text-align"] = al === "direita" ? "right" : al === "centro" ? "center" : "left";
  if (e.quebrar) { s["white-space"] = "normal"; s["align-items"] = "flex-start"; }
  if (e.borda) s["box-shadow"] = "inset 0 0 0 1px #1b1b1b";
  return s;
}

export default function Grade(props: {
  aba: number;
  estilos: Estilo[];
  versao: number;
  sel: Sel;
  setSel: (s: Sel) => void;
  edicao: Edicao | null;
  setEdicao: (e: Edicao | null) => void;
  confirmar: (texto: string, dl: number, dc: number) => void;
  mudou: () => void;
  avisar: (t: string) => void;
  aoFiltro?: (tem: boolean) => void;
}) {
  let rolagem!: HTMLDivElement;
  let campo: HTMLTextAreaElement | undefined;
  const [vista, setVista] = createSignal({ x: 0, y: 0, w: 1200, h: 800 });
  const [janela, setJanela] = createSignal<Janela>({ celulas: [], larguras: [], linhas: 0, colunas: 0, congelar: [0, 0], filtro: null, ocultas: [], alturas: [], mescladas: [] });
  const [arrastando, setArrastando] = createSignal(false);
  const [redim, setRedim] = createSignal<{ c: number; x0: number; w0: number; w: number } | null>(null);
  const [menu, setMenu] = createSignal<{ x: number; y: number; coluna: boolean; i: number } | null>(null);
  const [recorte, setRecorte] = createSignal<[number, [number, number, number, number]] | null>(null);

  const cols = createMemo(() => new Colunas(janela().larguras));
  const [redimL, setRedimL] = createSignal<{ l: number; y0: number; h0: number; h: number } | null>(null);
  const lin = createMemo(() => new Linhas(janela().ocultas, redimL() ? [...janela().alturas, [redimL()!.l, redimL()!.h] as [number, number]] : janela().alturas));
  /** Bloco mesclado que contém a célula. */
  const blocoDe = (l: number, c: number) => janela().mescladas.find(([l1, c1, l2, c2]) => l >= l1 && l <= l2 && c >= c1 && c <= c2);
  const [filtroAberto, setFiltroAberto] = createSignal<{ c: number; x: number; y: number } | null>(null);
  createEffect(() => props.aoFiltro?.(!!janela().filtro));
  const totalLinhas = () => Math.min(MAX_LINHAS, Math.max(janela().linhas + 60, lin().em(vista().y + vista().h) + 40));
  const totalColunas = () => Math.min(MAX_COLUNAS, Math.max(janela().colunas + 10, cols().em(vista().x + vista().w) + 6, 26));
  const visiveis = createMemo(() => {
    const v = vista();
    const l1 = Math.max(0, lin().em(v.y) - 2), l2 = Math.min(totalLinhas() - 1, lin().em(v.y + v.h) + 2);
    const c1 = Math.max(0, cols().em(v.x) - 1), c2 = Math.min(totalColunas() - 1, cols().em(v.x + v.w) + 1);
    return { l1, l2, c1, c2 };
  });

  let pedido = 0;
  const buscar = async () => {
    const v = visiveis();
    const n = ++pedido;
    const j = await excelApi.janela(props.aba, [v.l1, Math.max(0, v.c1 - 4), v.l2, v.c2 + 4]).catch(() => null);
    if (!j) return;
    // linhas e colunas congeladas ficam sempre à vista: busca também o que está nelas
    const [fl, fc] = j.congelar;
    const extras = await Promise.all([
      fl ? excelApi.janela(props.aba, [0, 0, fl - 1, v.c2 + 4]).catch(() => null) : null,
      fc ? excelApi.janela(props.aba, [v.l1, 0, v.l2, fc - 1]).catch(() => null) : null,
    ]);
    for (const x of extras) if (x) j.celulas.push(...x.celulas);
    // bloco mesclado que começa fora da área buscada: busca a primeira célula dele
    const fora = j.mescladas.filter(([l1, c1, l2, c2]) => l2 >= v.l1 && l1 <= v.l2 && c2 >= v.c1 && c1 <= v.c2 && (l1 < v.l1 || c1 < Math.max(0, v.c1 - 4)));
    for (const [l1, c1] of fora) { const x = await excelApi.janela(props.aba, [l1, c1, l1, c1]).catch(() => null); if (x) j.celulas.push(...x.celulas); }
    if (n === pedido) setJanela(j);
  };
  createEffect(on(() => [props.aba, props.versao, visiveis().l1, visiveis().l2, visiveis().c1, visiveis().c2], buscar));

  const mapa = createMemo(() => new Map(janela().celulas.map((x) => [`${x.l},${x.c}`, x])));
  const rolar = () => setVista({ x: rolagem.scrollLeft, y: rolagem.scrollTop, w: rolagem.clientWidth - CABECALHO_LINHA, h: rolagem.clientHeight - CABECALHO_COLUNA });
  onMount(() => {
    rolar();
    const ro = new ResizeObserver(rolar);
    ro.observe(rolagem);
    onCleanup(() => ro.disconnect());
  });

  const fixas = () => janela().congelar[0];
  const fixasC = () => janela().congelar[1];
  // célula sob o mouse (as congeladas não rolam)
  const celulaEm = (ev: MouseEvent): [number, number] => {
    const r = rolagem.getBoundingClientRect();
    const vx = ev.clientX - r.left - CABECALHO_LINHA, vy = ev.clientY - r.top - CABECALHO_COLUNA;
    const x = vx < cols().x(fixasC()) ? vx : vx + rolagem.scrollLeft;
    const y = vy < lin().y(fixas()) ? vy : vy + rolagem.scrollTop;
    return [lin().em(Math.max(0, y)), Math.max(0, cols().em(Math.max(0, x)))];
  };

  // mantém a célula ativa à vista
  createEffect(on(() => props.sel.b, ([l, c]) => {
    if (!rolagem) return;
    const x = cols().x(c), w = cols().largura(c), y = lin().y(l);
    const vw = rolagem.clientWidth - CABECALHO_LINHA, vh = rolagem.clientHeight - CABECALHO_COLUNA;
    if (x < rolagem.scrollLeft) rolagem.scrollLeft = x;
    else if (x + w > rolagem.scrollLeft + vw) rolagem.scrollLeft = x + w - vw;
    if (y < rolagem.scrollTop) rolagem.scrollTop = y;
    else if (y + ALTURA > rolagem.scrollTop + vh) rolagem.scrollTop = y + ALTURA - vh;
  }, { defer: true }));

  const inserirReferencia = (ref: string) => {
    const e = props.edicao;
    if (!e || !campo) return false;
    const pos = campo.selectionStart ?? e.texto.length;
    if (!aceitaReferencia(e.texto, pos)) return false;
    const novo = e.texto.slice(0, pos) + ref + e.texto.slice(pos);
    props.setEdicao({ ...e, texto: novo });
    queueMicrotask(() => { campo?.focus(); campo?.setSelectionRange(pos + ref.length, pos + ref.length); });
    return true;
  };

  const aoApertar = (ev: MouseEvent) => {
    if (ev.button !== 0) return;
    const p = celulaEm(ev);
    if (props.edicao && inserirReferencia(nome(p[0], p[1]))) { ev.preventDefault(); return; }
    if (props.edicao) props.confirmar(props.edicao.texto, 0, 0);
    const bl = blocoDe(p[0], p[1]);
    props.setSel(ev.shiftKey ? { a: props.sel.a, b: p } : bl ? { a: [bl[0], bl[1]], b: [bl[2], bl[3]] } : { a: p, b: p });
    setArrastando(true);
    rolagem.focus();
  };
  const aoMover = (ev: MouseEvent) => {
    const r = redim();
    if (r) { setRedim({ ...r, w: Math.max(24, r.w0 + ev.clientX - r.x0) }); return; }
    const rl = redimL();
    if (rl) { setRedimL({ ...rl, h: Math.max(12, rl.h0 + ev.clientY - rl.y0) }); return; }
    if (arrastando()) props.setSel({ a: props.sel.a, b: celulaEm(ev) });
  };
  const aoSoltar = async () => {
    setArrastando(false);
    const r = redim();
    if (r) {
      setRedim(null);
      await excelApi.largura(props.aba, r.c, r.w);
      props.mudou();
    }
    const rl = redimL();
    if (rl) {
      await excelApi.altura(props.aba, rl.l, rl.h);
      props.mudou();
      setRedimL(null);
    }
  };
  onMount(() => {
    window.addEventListener("mousemove", aoMover);
    window.addEventListener("mouseup", aoSoltar);
    onCleanup(() => { window.removeEventListener("mousemove", aoMover); window.removeEventListener("mouseup", aoSoltar); });
  });

  // ---------- teclado ----------
  const selArea = () => area(props.sel.a, props.sel.b);
  const mover = (dl: number, dc: number, estender = false) => {
    const [l, c] = props.sel.b;
    let nl = Math.min(MAX_LINHAS - 1, Math.max(0, l + dl));
    if (dl) nl = lin().visivel(nl, dl > 0 ? 1 : -1);
    const p: [number, number] = [nl, Math.min(MAX_COLUNAS - 1, Math.max(0, c + dc))];
    props.setSel(estender ? { a: props.sel.a, b: p } : { a: p, b: p });
  };
  const copiar = async (recortar: boolean) => {
    const a = selArea();
    const tsv = await excelApi.copiar(props.aba, a);
    try { await navigator.clipboard.writeText(tsv); } catch {
      const t = document.createElement("textarea");
      t.value = tsv; document.body.append(t); t.select(); document.execCommand("copy"); t.remove();
    }
    setRecorte(recortar ? [props.aba, a] : null);
    props.avisar(recortar ? "Recortado. Escolha onde colar." : "Copiado.");
  };
  const colar = async (texto: string) => {
    const [l, c] = area(props.sel.a, props.sel.b);
    try {
      const [nl, nc] = await excelApi.colar(props.aba, l, c, texto, recorte());
      setRecorte(null);
      if (nl && nc) props.setSel({ a: [l, c], b: [l + nl - 1, c + nc - 1] });
      props.mudou();
    } catch (e) { props.avisar(String(e)); }
  };
  const aoTeclar = async (ev: KeyboardEvent) => {
    const ed = props.edicao;
    if (ed) {
      // o editor ainda não pegou o foco: a tecla vai para ele mesmo assim
      if (ev.target === rolagem && !ed.naBarra) {
        if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); props.setEdicao({ ...ed, texto: ed.texto + ev.key }); }
        else if (ev.key === "Enter" || ev.key === "Tab") { ev.preventDefault(); props.confirmar(ed.texto, ev.key === "Enter" ? (ev.shiftKey ? -1 : 1) : 0, ev.key === "Tab" ? (ev.shiftKey ? -1 : 1) : 0); }
      }
      return;
    }
    const mod = ev.ctrlKey || ev.metaKey;
    const k = ev.key;
    const pare = () => ev.preventDefault();
    if (mod && k.toLowerCase() === "c") { pare(); await copiar(false); return; }
    if (mod && k.toLowerCase() === "x") { pare(); await copiar(true); return; }
    if (mod && k.toLowerCase() === "a") { pare(); props.setSel({ a: [0, 0], b: [Math.max(0, janela().linhas - 1), Math.max(0, janela().colunas - 1)] }); return; }
    if (mod && k === "Home") { pare(); props.setSel({ a: [0, 0], b: [0, 0] }); return; }
    if (mod) return;
    switch (k) {
      case "ArrowUp": pare(); mover(-1, 0, ev.shiftKey); return;
      case "ArrowDown": pare(); mover(1, 0, ev.shiftKey); return;
      case "ArrowLeft": pare(); mover(0, -1, ev.shiftKey); return;
      case "ArrowRight": pare(); mover(0, 1, ev.shiftKey); return;
      case "Tab": pare(); mover(0, ev.shiftKey ? -1 : 1); return;
      case "Enter": pare(); mover(ev.shiftKey ? -1 : 1, 0); return;
      case "PageDown": pare(); mover(Math.floor(vista().h / ALTURA), 0, ev.shiftKey); return;
      case "PageUp": pare(); mover(-Math.floor(vista().h / ALTURA), 0, ev.shiftKey); return;
      case "Home": pare(); props.setSel({ a: [props.sel.b[0], 0], b: [props.sel.b[0], 0] }); return;
      case "Delete": case "Backspace":
        pare();
        await excelApi.limpar(props.aba, selArea());
        props.mudou();
        return;
      case "F2": {
        pare();
        const t = await excelApi.conteudo(props.aba, props.sel.b[0], props.sel.b[1]);
        props.setEdicao({ texto: t, naBarra: false });
        return;
      }
      case "Escape": setRecorte(null); return;
    }
    if (k.length === 1 && !ev.altKey) {
      pare();
      props.setSel({ a: props.sel.b, b: props.sel.b });
      props.setEdicao({ texto: k, naBarra: false });
    }
  };
  const aoColar = (ev: ClipboardEvent) => {
    if (props.edicao || document.activeElement !== rolagem) return;
    const t = ev.clipboardData?.getData("text/plain");
    if (t == null) return;
    ev.preventDefault();
    colar(t);
  };
  onMount(() => { document.addEventListener("paste", aoColar); onCleanup(() => document.removeEventListener("paste", aoColar)); });

  // foco no editor da célula quando começa a editar
  createEffect(on(() => props.edicao && !props.edicao.naBarra, (sim) => {
    if (sim) queueMicrotask(() => { campo?.focus(); const n = campo?.value.length ?? 0; campo?.setSelectionRange(n, n); });
    else if (!props.edicao) rolagem?.focus();
  }));

  const linhas = () => Array.from({ length: visiveis().l2 - visiveis().l1 + 1 }, (_, i) => visiveis().l1 + i).filter((l) => !lin().oculta(l));
  const colunasVis = () => Array.from({ length: visiveis().c2 - visiveis().c1 + 1 }, (_, i) => visiveis().c1 + i);
  const largura = (c: number) => (redim()?.c === c ? redim()!.w : cols().largura(c));
  const xDe = (c: number) => cols().x(c) + (redim() && c > redim()!.c ? redim()!.w - cols().largura(redim()!.c) : 0);
  const caixaSel = () => {
    const [l1, c1, l2, c2] = selArea();
    return { left: xDe(c1), top: lin().y(l1), width: xDe(c2) + largura(c2) - xDe(c1), height: lin().y(l2 + 1) - lin().y(l1) };
  };
  const linhaSel = (l: number) => { const [l1, , l2] = selArea(); return l >= l1 && l <= l2; };
  const colSel = (c: number) => { const [, c1, , c2] = selArea(); return c >= c1 && c <= c2; };

  const fazerMenu = async (acao: "antes" | "depois" | "apagar") => {
    const m = menu();
    setMenu(null);
    if (!m) return;
    const [l1, c1, l2, c2] = selArea();
    const [i1, i2] = m.coluna ? [c1, c2] : [l1, l2];
    const qtd = i2 - i1 + 1;
    try {
      if (acao === "apagar") await excelApi.linhasColunas(props.aba, m.coluna, i1, -qtd);
      else await excelApi.linhasColunas(props.aba, m.coluna, acao === "antes" ? i1 : i2 + 1, qtd);
      props.mudou();
    } catch (e) { props.avisar(String(e)); }
  };

  function Cel(p: { l: number; c: number; fixa?: boolean; bloco?: [number, number, number, number] }) {
    const v = () => mapa().get(`${p.l},${p.c}`);
    const larg = () => (p.bloco ? xDe(p.bloco[3]) + largura(p.bloco[3]) - xDe(p.c) : largura(p.c));
    const alt = () => (p.bloco ? lin().y(p.bloco[2] + 1) - lin().y(p.l) : lin().altura(p.l));
    return (
      <div class="cel" data-ref={p.fixa ? undefined : nome(p.l, p.c)} classList={{ erro: v()?.tipo === "erro" }}
        style={{ left: `${xDe(p.c)}px`, top: `${lin().y(p.l)}px`, width: `${larg()}px`, height: `${alt()}px`, ...(p.bloco ? { "z-index": "1", background: "#fff", "justify-content": "center" } : {}), ...css(props.estilos[v()?.estilo ?? 0], v()?.tipo ?? "texto"), ...(v()?.fundo ? { background: v()!.fundo! } : {}), ...(v()?.cor ? { color: v()!.cor! } : {}) }}>
        <span>{caber(v()?.texto ?? "", v()?.tipo ?? "texto", larg(), !!props.estilos[v()?.estilo ?? 0]?.negrito)}</span>
      </div>
    );
  }
  const ate = (n: number) => Array.from({ length: n }, (_, i) => i);
  // botões ▾ na linha de títulos do filtro
  function Botoes() {
    return (
      <Show when={janela().filtro}>
        {(f) => (
          <For each={ate(f().area[3] - f().area[1] + 1).map((i) => f().area[1] + i)}>
            {(c) => (
              <button class="botao-filtro" classList={{ ligado: !!f().colunas[String(c)] }} aria-label={`Filtrar coluna ${letras(c)}`} title={f().colunas[String(c)] ? "Filtro ligado nesta coluna" : "Filtrar"}
                style={{ left: `${xDe(c) + largura(c) - 20}px`, top: `${lin().y(f().area[0]) + 3}px` }}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setFiltroAberto({ c, x: r.left, y: r.bottom + 2 }); }}>▾</button>
            )}
          </For>
        )}
      </Show>
    );
  }

  return (
    <div class="grade-excel" ref={rolagem} tabIndex={0} onScroll={rolar} onKeyDown={aoTeclar} onMouseDown={(e) => { if (menu()) setMenu(null); e.target === rolagem && rolagem.focus(); }}
      style={{ "--cab-l": `${CABECALHO_LINHA}px`, "--cab-c": `${CABECALHO_COLUNA}px` }}>
      <div class="area-total" style={{ width: `${cols().x(totalColunas()) + CABECALHO_LINHA}px`, height: `${lin().y(totalLinhas()) + CABECALHO_COLUNA}px` }}>
        {/* cabeçalho das colunas */}
        <div class="cab-colunas" style={{ top: `${vista().y}px` }}>
          <For each={colunasVis()}>
            {(c) => (
              <div class="cab-col" classList={{ sel: colSel(c) }} style={{ left: `${xDe(c) + CABECALHO_LINHA}px`, width: `${largura(c)}px` }}
                onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); props.setSel(e.shiftKey ? { a: props.sel.a, b: [MAX_LINHAS - 1, c] } : { a: [0, c], b: [MAX_LINHAS - 1, c] }); rolagem.focus(); }}
                onContextMenu={(e) => { e.preventDefault(); if (!colSel(c)) props.setSel({ a: [0, c], b: [MAX_LINHAS - 1, c] }); setMenu({ x: e.clientX, y: e.clientY, coluna: true, i: c }); }}>
                {letras(c)}
                <span class="alca-col" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); setRedim({ c, x0: e.clientX, w0: cols().largura(c), w: cols().largura(c) }); }} />
              </div>
            )}
          </For>
        </div>
        {/* cabeçalho das linhas */}
        <div class="cab-linhas" style={{ left: `${vista().x}px` }}>
          <For each={linhas()}>
            {(l) => (
              <div class="cab-lin" classList={{ sel: linhaSel(l) }} style={{ top: `${lin().y(l) + CABECALHO_COLUNA}px`, height: `${lin().altura(l)}px` }}
                onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); props.setSel(e.shiftKey ? { a: props.sel.a, b: [l, MAX_COLUNAS - 1] } : { a: [l, 0], b: [l, MAX_COLUNAS - 1] }); rolagem.focus(); }}
                onContextMenu={(e) => { e.preventDefault(); if (!linhaSel(l)) props.setSel({ a: [l, 0], b: [l, MAX_COLUNAS - 1] }); setMenu({ x: e.clientX, y: e.clientY, coluna: false, i: l }); }}>
                {l + 1}
                <span class="alca-lin" onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); setRedimL({ l, y0: e.clientY, h0: lin().altura(l), h: lin().altura(l) }); }} />
              </div>
            )}
          </For>
        </div>
        <For each={ate(fixas())}>{(l) => <div class="cab-lin fixo" classList={{ sel: linhaSel(l) }} style={{ left: `${vista().x}px`, top: `${vista().y + lin().y(l) + CABECALHO_COLUNA}px` }}>{l + 1}</div>}</For>
        <For each={ate(fixasC())}>{(c) => <div class="cab-col fixo" classList={{ sel: colSel(c) }} style={{ top: `${vista().y}px`, left: `${vista().x + xDe(c) + CABECALHO_LINHA}px`, width: `${largura(c)}px` }}>{letras(c)}</div>}</For>
        <div class="canto" style={{ left: `${vista().x}px`, top: `${vista().y}px` }} onMouseDown={(e) => { e.stopPropagation(); props.setSel({ a: [0, 0], b: [MAX_LINHAS - 1, MAX_COLUNAS - 1] }); }} />
        {/* células */}
        <div class="celulas" style={{ left: `${CABECALHO_LINHA}px`, top: `${CABECALHO_COLUNA}px` }} onMouseDown={aoApertar}
          onDblClick={async (e) => { const [l, c] = celulaEm(e); props.setSel({ a: [l, c], b: [l, c] }); props.setEdicao({ texto: await excelApi.conteudo(props.aba, l, c), naBarra: false }); }}>
          <For each={linhas()}>
            {(l) => (
              <For each={colunasVis()}>
                {(c) => <Show when={!blocoDe(l, c)}><Cel l={l} c={c} /></Show>}
              </For>
            )}
          </For>
          <Show when={recorte() && recorte()![0] === props.aba}>
            {(() => { const [l1, c1, l2, c2] = recorte()![1]; return <div class="marca-recorte" style={{ left: `${xDe(c1)}px`, top: `${lin().y(l1)}px`, width: `${xDe(c2) + largura(c2) - xDe(c1)}px`, height: `${lin().y(l2 + 1) - lin().y(l1)}px` }} />; })()}
          </Show>
          <div class="selecao" style={{ left: `${caixaSel().left}px`, top: `${caixaSel().top}px`, width: `${caixaSel().width}px`, height: `${caixaSel().height}px` }} />
          {(() => {
            const b = () => blocoDe(props.sel.b[0], props.sel.b[1]) ?? [props.sel.b[0], props.sel.b[1], props.sel.b[0], props.sel.b[1]];
            return <div class="ativa" style={{ left: `${xDe(b()[1])}px`, top: `${lin().y(b()[0])}px`, width: `${xDe(b()[3]) + largura(b()[3]) - xDe(b()[1])}px`, height: `${lin().y(b()[2] + 1) - lin().y(b()[0])}px` }} />;
          })()}
          <Show when={props.edicao && !props.edicao.naBarra}>
            <textarea ref={campo} class="editor-cel" spellcheck={false} value={props.edicao!.texto}
              style={{ left: `${xDe(props.sel.b[1])}px`, top: `${lin().y(props.sel.b[0])}px`, "min-width": `${largura(props.sel.b[1])}px`, ...css(props.estilos[mapa().get(`${props.sel.b[0]},${props.sel.b[1]}`)?.estilo ?? 0], "texto") }}
              onInput={(e) => props.setEdicao({ texto: e.currentTarget.value, naBarra: false })}
              onMouseDown={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation(); // a grade não pode tratar a mesma tecla de novo
                if (e.key === "Enter" && !e.altKey) { e.preventDefault(); props.confirmar(e.currentTarget.value, e.shiftKey ? -1 : 1, 0); }
                else if (e.key === "Enter" && e.altKey) { e.preventDefault(); const t = e.currentTarget; const p = t.selectionStart; t.setRangeText("\n", p, t.selectionEnd, "end"); props.setEdicao({ texto: t.value, naBarra: false }); }
                else if (e.key === "Tab") { e.preventDefault(); props.confirmar(e.currentTarget.value, 0, e.shiftKey ? -1 : 1); }
                else if (e.key === "Escape") { e.preventDefault(); props.setEdicao(null); }
              }} />
          </Show>
          <For each={janela().mescladas.filter(([l1, c1, l2, c2]) => l2 >= visiveis().l1 && l1 <= visiveis().l2 && c2 >= visiveis().c1 && c1 <= visiveis().c2)}>
            {(b) => <Cel l={b[0]} c={b[1]} bloco={b} />}
          </For>
          <Botoes />
          <Graficos aba={props.aba} versao={props.versao} mudou={props.mudou} avisar={props.avisar} />
          <Show when={fixas() > 0}>
            <div class="congeladas linhas-fixas" style={{ top: `${vista().y}px`, height: `${lin().y(fixas())}px`, width: `${cols().x(totalColunas())}px` }}>
              <For each={ate(fixas())}>{(l) => <For each={colunasVis()}>{(c) => <Cel l={l} c={c} fixa />}</For>}</For>
              <Show when={(janela().filtro?.area[0] ?? 99999) < fixas()}><Botoes /></Show>
            </div>
          </Show>
          <Show when={fixasC() > 0}>
            <div class="congeladas colunas-fixas" style={{ left: `${vista().x}px`, width: `${cols().x(fixasC())}px`, height: `${lin().y(totalLinhas())}px` }}>
              <For each={linhas()}>{(l) => <For each={ate(fixasC())}>{(c) => <Cel l={l} c={c} fixa />}</For>}</For>
            </div>
          </Show>
          <Show when={fixas() > 0 && fixasC() > 0}>
            <div class="congeladas canto-fixo" style={{ left: `${vista().x}px`, top: `${vista().y}px`, width: `${cols().x(fixasC())}px`, height: `${lin().y(fixas())}px` }}>
              <For each={ate(fixas())}>{(l) => <For each={ate(fixasC())}>{(c) => <Cel l={l} c={c} fixa />}</For>}</For>
            </div>
          </Show>
        </div>
      </div>
      <Show when={filtroAberto()}>
        {(fa) => (
          <FiltroMenu aba={props.aba} c={fa().c} x={fa().x} y={fa().y} marcados={janela().filtro?.colunas[String(fa().c)] ?? null}
            fechar={() => { setFiltroAberto(null); rolagem.focus(); }}
            aplicar={async (v) => { const c = fa().c; setFiltroAberto(null); await excelApi.filtrarColuna(props.aba, c, v); props.mudou(); rolagem.focus(); }} />
        )}
      </Show>
      <Show when={menu()}>
        {(m) => (
          <div class="menu-excel card" style={{ left: `${m().x}px`, top: `${m().y}px` }} onMouseDown={(e) => e.stopPropagation()} role="menu">
            <button role="menuitem" onClick={() => fazerMenu("antes")}>{m().coluna ? "Inserir coluna à esquerda" : "Inserir linha acima"}</button>
            <button role="menuitem" onClick={() => fazerMenu("depois")}>{m().coluna ? "Inserir coluna à direita" : "Inserir linha abaixo"}</button>
            <button role="menuitem" class="perigo" onClick={() => fazerMenu("apagar")}>{m().coluna ? "Apagar coluna(s)" : "Apagar linha(s)"}</button>
          </div>
        )}
      </Show>
    </div>
  );
}