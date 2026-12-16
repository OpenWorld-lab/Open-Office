import { For, Show, createMemo } from "solid-js";
import { ALTURA, LARGURA, corTexto, fonteTexto, type Elemento, type Fonte, type Slide, type Tabela, type Tema, type Texto } from "./modelo";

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
  aoEditar?: (texto: string) => void;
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
                            <For each={el.texto.split("\n")}>
                              {(l) => <div class="linha" classList={{ marcador: el.estilo.marcadores && !!l.trim() }}>{l || "\u00a0"}</div>}
                            </For>
                          </Show>
                        </div>
                      }>
                        <textarea class="texto-el editor-texto" style={estiloTexto(el, props.tema)} value={el.texto} spellcheck={true}
                          ref={(t) => queueMicrotask(() => { t.focus(); t.setSelectionRange(t.value.length, t.value.length); })}
                          onInput={(ev) => props.aoEditar?.(ev.currentTarget.value)} onMouseDown={(ev) => ev.stopPropagation()} />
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