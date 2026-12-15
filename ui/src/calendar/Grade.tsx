import { For, Show, createSignal, onCleanup, onMount } from "solid-js";
import { type Ocorrencia, type TarefaNoDia } from "./api";
import { DIA, HORA, MIN, arredondar, encaixar, hora, inicioDoDia, mesmoDia, somarDias } from "./datas";

export const ALTURA_HORA = 48;
const PX_MIN = ALTURA_HORA / 60;

type Arrasto =
  | { tipo: "criar"; dia: number; de: number; ate: number }
  | { tipo: "mover"; o: Ocorrencia; desloc: number; ini: number; fim: number; moveu: boolean }
  | { tipo: "fim"; o: Ocorrencia; fim: number };

/** Semana ou Dia: horários de 0h a 24h, com arrastar para criar, mover e esticar. */
export default function Grade(props: {
  dias: number[];
  eventos: Ocorrencia[];
  tarefas: TarefaNoDia[];
  abrir: (o: Ocorrencia) => void;
  criar: (ini: number, fim: number, diaInteiro: boolean) => void;
  mover: (o: Ocorrencia, ini: number, fim: number) => void;
  irParaDia: (d: number) => void;
  Tarefa: (p: { t: TarefaNoDia }) => any;
}) {
  const [arrasto, setArrasto] = createSignal<Arrasto | null>(null);
  const [agora, setAgora] = createSignal(Date.now());
  let rolagem: HTMLDivElement | undefined;
  let colunas: HTMLDivElement | undefined;
  const relogio = setInterval(() => setAgora(Date.now()), 60_000);
  onCleanup(() => clearInterval(relogio));
  onMount(() => rolagem && (rolagem.scrollTop = 7 * ALTURA_HORA - 8));

  const diaInteiro = (d: number) => props.eventos.filter((o) => o.dia_inteiro && o.inicio < somarDias(d, 1) && o.fim > d);
  const doDia = (d: number) => {
    const fim = somarDias(d, 1);
    return encaixar(props.eventos.filter((o) => !o.dia_inteiro && o.inicio < fim && o.fim > d));
  };
  const tarefasSemHora = (d: number) => props.tarefas.filter((t) => !t.com_hora && mesmoDia(t.prazo, d));
  const tarefasComHora = (d: number) => props.tarefas.filter((t) => t.com_hora && mesmoDia(t.prazo, d));

  /** Hora (arredondada a 15 min) e dia sob o ponteiro. */
  const ponto = (ev: PointerEvent): { dia: number; ms: number } | null => {
    if (!colunas) return null;
    const cols = [...colunas.querySelectorAll<HTMLElement>(".dia-col")];
    const i = cols.findIndex((c) => { const r = c.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX < r.right; });
    const col = cols[i < 0 ? (ev.clientX < cols[0].getBoundingClientRect().left ? 0 : cols.length - 1) : i];
    const dia = props.dias[cols.indexOf(col)];
    const y = Math.min(Math.max(ev.clientY - col.getBoundingClientRect().top, 0), 24 * ALTURA_HORA);
    return { dia, ms: Math.min(arredondar(dia + (y / PX_MIN) * MIN), somarDias(dia, 1)) };
  };

  const soltarTudo = () => { window.removeEventListener("pointermove", mexer); window.removeEventListener("pointerup", soltar); };
  const mexer = (ev: PointerEvent) => {
    const a = arrasto();
    const p = ponto(ev);
    if (!a || !p) return;
    if (a.tipo === "criar") setArrasto({ ...a, ate: p.ms });
    if (a.tipo === "fim") setArrasto({ ...a, fim: Math.max(p.ms, a.o.inicio + 15 * MIN) });
    if (a.tipo === "mover") {
      const dur = a.o.fim - a.o.inicio;
      const ini = arredondar(p.ms - a.desloc);
      setArrasto({ ...a, ini, fim: ini + dur, moveu: a.moveu || ini !== a.o.inicio });
    }
  };
  const soltar = () => {
    soltarTudo();
    const a = arrasto();
    setArrasto(null);
    if (!a) return;
    if (a.tipo === "criar") {
      const [x, y] = a.de <= a.ate ? [a.de, a.ate] : [a.ate, a.de];
      props.criar(x, y - x < 15 * MIN ? x + HORA : y, false);
    } else if (a.tipo === "fim") {
      if (a.fim !== a.o.fim) props.mover(a.o, a.o.inicio, a.fim);
    } else if (a.moveu) props.mover(a.o, a.ini, a.fim);
    else props.abrir(a.o);
  };
  const comecar = (ev: PointerEvent, a: Arrasto) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    setArrasto(a);
    window.addEventListener("pointermove", mexer);
    window.addEventListener("pointerup", soltar);
  };
  onCleanup(soltarTudo);

  const topo = (ms: number, dia: number) => Math.max(0, (ms - dia) / MIN) * PX_MIN;
  const alto = (ini: number, fim: number, dia: number) => Math.max(18, (Math.min(fim, somarDias(dia, 1)) - Math.max(ini, dia)) / MIN * PX_MIN);
  const fantasmaCriar = (d: number) => { const a = arrasto(); return a?.tipo === "criar" && mesmoDia(a.de, d) ? a : null; };
  const fantasmaMover = (d: number) => { const a = arrasto(); return a?.tipo === "mover" && a.moveu && mesmoDia(a.ini, d) ? a : null; };

  return (
    <div class="grade-semana" style={{ "--colunas": props.dias.length }}>
      <div class="cab-dias">
        <span />
        <For each={props.dias}>
          {(d) => (
            <button class="cab-dia" classList={{ hoje: mesmoDia(d, agora()) }} onClick={() => props.irParaDia(d)}>
              <span>{new Intl.DateTimeFormat("pt-BR", { weekday: "short" }).format(d).replace(".", "")}</span>
              <b>{new Date(d).getDate()}</b>
            </button>
          )}
        </For>
      </div>
      <div class="linha-dia-inteiro">
        <span class="rot">dia todo</span>
        <For each={props.dias}>
          {(d) => (
            <div class="celula-di" onDblClick={() => props.criar(d, somarDias(d, 1), true)}>
              <For each={diaInteiro(d)}>
                {(o) => <button class="chip" style={{ "--cor": o.cor }} onClick={() => props.abrir(o)}>{o.titulo}</button>}
              </For>
              <For each={tarefasSemHora(d)}>{(t) => <props.Tarefa t={t} />}</For>
            </div>
          )}
        </For>
      </div>
      <div class="rolagem" ref={rolagem}>
        <div class="horas">
          <For each={Array.from({ length: 24 }, (_, h) => h)}>{(h) => <span style={{ top: `${h * ALTURA_HORA}px` }}>{h ? `${String(h).padStart(2, "0")}:00` : ""}</span>}</For>
        </div>
        <div class="colunas" ref={colunas}>
          <For each={props.dias}>
            {(d) => (
              <div class="dia-col" classList={{ hoje: mesmoDia(d, agora()) }}
                onPointerDown={(ev) => { const p = ponto(ev); if (p) comecar(ev, { tipo: "criar", dia: d, de: p.ms, ate: p.ms + HORA }); }}>
                <For each={doDia(d)}>
                  {(x) => (
                    <div class="bloco" classList={{ leitura: x.item.somente_leitura, curto: x.item.fim - x.item.inicio <= 45 * MIN, movendo: (arrasto() as any)?.o?.ocorrencia === x.item.ocorrencia && (arrasto() as any)?.o?.evento_id === x.item.evento_id }}
                      style={{ "--cor": x.item.cor, top: `${topo(x.item.inicio, d)}px`, height: `${alto(x.item.inicio, x.item.fim, d)}px`,
                        left: `calc(${(x.coluna / x.colunas) * 100}% + 2px)`, width: `calc(${100 / x.colunas}% - 4px)` }}
                      onPointerDown={(ev) => {
                        if (x.item.somente_leitura) { ev.stopPropagation(); return; }
                        const p = ponto(ev);
                        if (p) comecar(ev, { tipo: "mover", o: x.item, desloc: p.ms - x.item.inicio, ini: x.item.inicio, fim: x.item.fim, moveu: false });
                      }}
                      onClick={(ev) => { ev.stopPropagation(); if (x.item.somente_leitura) props.abrir(x.item); }}
                      title={`${x.item.titulo}\n${hora(x.item.inicio)} – ${hora(x.item.fim)}${x.item.local ? `\n${x.item.local}` : ""}`}>
                      <span class="t">{x.item.titulo}</span>
                      <span class="h">{hora(x.item.inicio)} – {hora(x.item.fim)}{x.item.local ? ` · ${x.item.local}` : ""}</span>
                      <Show when={!x.item.somente_leitura}>
                        <span class="alca" onPointerDown={(ev) => comecar(ev, { tipo: "fim", o: x.item, fim: x.item.fim })} />
                      </Show>
                    </div>
                  )}
                </For>
                <For each={tarefasComHora(d)}>
                  {(t) => <div class="tarefa-hora" style={{ top: `${topo(t.prazo, d)}px` }} onPointerDown={(e) => e.stopPropagation()}><props.Tarefa t={t} /></div>}
                </For>
                <Show when={fantasmaCriar(d)}>
                  {(a) => { const [x, y] = a().de <= a().ate ? [a().de, a().ate] : [a().ate, a().de]; return <div class="sombra-arrasto" style={{ top: `${topo(x, d)}px`, height: `${alto(x, Math.max(y, x + 15 * MIN), d)}px` }}>{hora(x)} – {hora(Math.max(y, x + 15 * MIN))}</div>; }}
                </Show>
                <Show when={fantasmaMover(d)}>
                  {(a) => <div class="sombra-arrasto" style={{ "--cor": a().o.cor, top: `${topo(a().ini, d)}px`, height: `${alto(a().ini, a().fim, d)}px` }}>{a().o.titulo}<br />{hora(a().ini)} – {hora(a().fim)}</div>}
                </Show>
                <Show when={(() => { const a = arrasto(); return a?.tipo === "fim" && mesmoDia(a.o.inicio, d) ? a : null; })()}>
                  {(a) => <div class="sombra-arrasto" style={{ "--cor": a().o.cor, top: `${topo(a().o.inicio, d)}px`, height: `${alto(a().o.inicio, a().fim, d)}px` }}>até {hora(a().fim)}</div>}
                </Show>
                <Show when={mesmoDia(d, agora())}>
                  <div class="agora" style={{ top: `${topo(agora(), inicioDoDia(agora()))}px` }} />
                </Show>
              </div>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

export { DIA };