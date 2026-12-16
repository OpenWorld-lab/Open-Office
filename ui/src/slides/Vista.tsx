import { For, Show, createEffect, createMemo, on, onCleanup, onMount } from "solid-js";
import { ALTURA, LARGURA, corTexto, fonteTexto, pedacos, type Elemento, type Fonte, type Slide, type Tabela, type Tema, type Texto, type Trecho } from "./modelo";
import { cssMarca, htmlEditor, lerEditor, selecaoEm, selecionar } from "./rico";

// seleção do editor de texto aberto (fica guardada quando o foco vai para a barra)
let editorAtivo: HTMLDivElement | null = null;
let ultimaSel: [number, number] | null = null;
if (typeof document !== "undefined") document.addEventListener("selectionchange", () => {
  if (editorAtivo && document.activeElement === editorAtivo) ultimaSel = selecaoEm(editorAtivo);
});
/** Pedaço selecionado na caixa de texto que está sendo editada. */
export const selecaoTexto = (): [number, number] | null => (editorAtivo ? ultimaSel : null);

function EditorTexto(props: { el: Texto; tema: Tema; aoEditar?: (texto: string, trechos: Trecho[]) => void; aoAtalho?: (tecla: string) => void }) {
  let div!: HTMLDivElement;
  let ultimo: { texto: string; trechos: Trecho[] } | null = null;
  const desenhar = (sel: [number, number] | null) => {
    div.innerHTML = htmlEditor(props.el.texto, props.el.trechos, props.el.estilo.marcadores);
    if (sel) selecionar(div, sel[0], sel[1]);
  };
  onMount(() => {
    editorAtivo = div;
    ultimaSel = null;
    desenhar(null);
    queueMicrotask(() => { div.focus(); selecionar(div, props.el.texto.length, props.el.texto.length); ultimaSel = [props.el.texto.length, props.el.texto.length]; });
  });
  onCleanup(() => { if (editorAtivo === div) { editorAtivo = null; ultimaSel = null; } });
  // mudança que não veio da digitação (negrito num pedaço, desfazer…): redesenha e mantém a seleção
  createEffect(on(() => [props.el.texto, props.el.trechos, props.el.estilo.marcadores] as const, ([tx, tr]) => {
    if (ultimo && ultimo.texto === tx && ultimo.trechos === tr) return;
    const s = ultimaSel;
    desenhar(s);
    if (s) div.focus();
  }, { defer: true }));
  return (
    <div ref={div} class="texto-el editor-texto" contentEditable style={estiloTexto(props.el, props.tema)} spellcheck={true} role="textbox" aria-multiline="true" aria-label="Texto da caixa"
      onInput={() => { const r = lerEditor(div); ultimo = r; props.aoEditar?.(r.texto, r.trechos); }}
      onPaste={(ev) => { ev.preventDefault(); document.execCommand("insertText", false, ev.clipboardData?.getData("text/plain") ?? ""); }}
      onKeyDown={(ev) => { const k = ev.key.toLowerCase(); if ((ev.ctrlKey || ev.metaKey) && ["b", "i", "u"].includes(k)) { ev.preventDefault(); ev.stopPropagation(); props.aoAtalho?.(k); } }}
      onMouseDown={(ev) => ev.stopPropagation()} />
  );
}

export const CSS_FONTE: Record<Fonte, string> = { Roboto: "Roboto, sans-serif", "Roboto Serif": "'Roboto Serif', serif", "Roboto Mono": "'Roboto Mono', monospace" };
const PT = 4 / 3;
const DICA: Record<string, string> = { titulo: "Clique duas vezes para pôr o título", subtitulo: "Subtítulo", corpo: "Clique duas vezes para escrever", livre: "Texto" };

export function estiloTexto(e: Texto, t: Tema): Record<string, string> {
  const s = e.estilo;
  return {
    "font-family": CSS_FONTE[fonteTexto(e, t)],
    "font-size": `${s.tamanho * PT}px`,
    color: corTexto(e, t),
    "font-weight": s.negrito ? "700" : "400",
    "font-style": s.italico ? "italic" : "normal",
    "text-decoration": s.sublinhado ? "underline" : "none",
    "text-align": s.alinhar === "centro" ? "center" : s.alinhar === "direita" ? "right" : "left",
    "justify-content": s.vertical === "meio" ? "center" : s.vertical === "base" ? "flex-end" : "flex-start",
    background: e.fundo ?? "transparent",
  };
}

function Forma(props: { e: Extract<Elemento, { tipo: "forma" }> }) {
  const e = () => props.e;
  const fill = () => e().preenchimento ?? "none";
  const stroke = () => e().borda ?? "none";
  const sw = () => (e().borda ? e().espessura : 0);
  return (
    <svg class="forma-el" width={Math.max(1, e().w)} height={Math.max(1, e().h)} viewBox={`0 0 ${Math.max(1, e().w)} ${Math.max(1, e().h)}`} overflow="visible">
      {(() => {
        const { w, h } = e();
        const i = sw() / 2;
        switch (e().forma) {
          case "elipse": return <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0, w / 2 - i)} ry={Math.max(0, h / 2 - i)} fill={fill()} stroke={stroke()} stroke-width={sw()} />;
          case "arredondado": return <rect x={i} y={i} width={Math.max(0, w - 2 * i)} height={Math.max(0, h - 2 * i)} rx={Math.min(w, h) * 0.12} fill={fill()} stroke={stroke()} stroke-width={sw()} />;
          case "seta": return <polygon points={`0,${h * 0.25} ${w - h * 0.5},${h * 0.25} ${w - h * 0.5},0 ${w},${h / 2} ${w - h * 0.5},${h} ${w - h * 0.5},${h * 0.75} 0,${h * 0.75}`} fill={fill()} stroke={stroke()} stroke-width={sw()} />;
          case "linha": return <line x1={0} y1={0} x2={w} y2={h} stroke={e().borda ?? "#000"} stroke-width={Math.max(1, e().espessura)} />;
          default: return <rect x={i} y={i} width={Math.max(0, w - 2 * i)} height={Math.max(0, h - 2 * i)} fill={fill()} stroke={stroke()} stroke-width={sw()} />;
        }
      })()}
    </svg>
  );
}

function TabelaEl(props: { e: Tabela; tema: Tema; editando: boolean; aoEditar?: (l: number, c: number, texto: string) => void }) {
  const t = () => props.tema;
  return (
    <table class="tabela-el" style={{ "font-family": CSS_FONTE[t().corpo], "font-size": `${props.e.tamanho * PT}px`, color: t().texto, "--borda-tabela": t().texto }}>
      <tbody>
        <For each={props.e.celulas}>{(linha, l) => (
          <tr classList={{ cabeca: props.e.cabecalho && l() === 0 }} style={props.e.cabecalho && l() === 0 ? { background: t().destaque, color: t().fundo } : {}}>
            <For each={linha}>{(cel, c) => (
              <td>
                <Show when={props.editando} fallback={cel || "\u00a0"}>
                  <textarea class="celula-tabela" value={cel} rows={1} aria-label={`Linha ${l() + 1}, coluna ${c() + 1}`}
                    onInput={(ev) => props.aoEditar?.(l(), c(), ev.currentTarget.value)} onMouseDown={(ev) => ev.stopPropagation()} />
                </Show>
              </td>
            )}</For>
          </tr>
        )}</For>
      </tbody>
    </table>
  );
}

/** Um slide desenhado em 960 × 540 e encolhido para a `escala`. */
export default function Vista(props: {
  slide: Slide;
  tema: Tema;
  escala: number;
  dicas?: boolean;
  /** ids que ainda não apareceram (animação). */
  escondidos?: Set<string>;
  animar?: boolean;
  editando?: string | null;
  aoEditar?: (texto: string, trechos: Trecho[]) => void;
  aoAtalho?: (tecla: string) => void;
  aoApertar?: (ev: MouseEvent, id: string) => void;
  aoDuplo?: (id: string) => void;
  aoEditarCelula?: (l: number, c: number, texto: string) => void;
}) {
  const ids = createMemo(() => props.slide.elementos.filter((e) => !props.escondidos?.has(e.id)).map((e) => e.id));
  const mapa = createMemo(() => new Map(props.slide.elementos.map((e) => [e.id, e])));
  return (
    <div class="vista-slide" style={{ width: `${LARGURA * props.escala}px`, height: `${ALTURA * props.escala}px` }}>
      <div class="folha-slide" style={{ transform: `scale(${props.escala})`, background: props.slide.fundo ?? props.tema.fundo }}>
        <For each={ids()}>
          {(id) => {
            const e = () => mapa().get(id)!;
            return (
              <Show when={mapa().get(id)}>
                <div class={`el el-${e().tipo}`} classList={{ [`anim-${e().animacao}`]: !!props.animar && e().animacao !== "nenhuma" }} data-id={id}
                  style={{ left: `${e().x}px`, top: `${e().y}px`, width: `${e().w}px`, height: `${e().h}px`, transform: e().giro ? `rotate(${e().giro}deg)` : undefined }}
                  onMouseDown={(ev) => props.aoApertar?.(ev, id)} onDblClick={() => props.aoDuplo?.(id)}>
                  {(() => {
                    const el = e();
                    if (el.tipo === "imagem") return <img src={el.src} alt="" draggable={false} />;
                    if (el.tipo === "forma") return <Forma e={el} />;
                    if (el.tipo === "tabela") return <TabelaEl e={el} tema={props.tema} editando={props.editando === id} aoEditar={props.aoEditarCelula} />;
                    return (
                      <Show when={props.editando === id} fallback={
                        <div class="texto-el" style={estiloTexto(el, props.tema)} classList={{ dica: !el.texto && !!props.dicas }}>
                          <Show when={el.texto || !props.dicas} fallback={<div class="linha">{DICA[el.papel]}</div>}>
                            <For each={pedacos(el.texto, el.trechos)}>
                              {(l) => <div class="linha" classList={{ marcador: el.estilo.marcadores && l.some((p) => !!p.t.trim()) }}>
                                {l.length ? <For each={l}>{(p) => (Object.keys(p.m).length ? <span style={cssMarca(p.m)}>{p.t}</span> : p.t)}</For> : "\u00a0"}
                              </div>}
                            </For>
                          </Show>
                        </div>
                      }>
                        <EditorTexto el={el} tema={props.tema} aoEditar={props.aoEditar} aoAtalho={props.aoAtalho} />
                      </Show>
                    );
                  })()}
                </div>
              </Show>
            );
          }}
        </For>
      </div>
    </div>
  );
}