import { For, createEffect, createResource, createSignal, on, onCleanup, onMount } from "solid-js";
import { ArcElement, BarController, BarElement, CategoryScale, Chart, Legend, LineController, LineElement, LinearScale, PieController, PointElement, Tooltip } from "chart.js";
import { excelApi, type Grafico, type GraficoTela } from "./api";

Chart.register(BarController, BarElement, LineController, LineElement, PointElement, PieController, ArcElement, CategoryScale, LinearScale, Legend, Tooltip);
const CORES = ["#2b6cdf", "#21a366", "#e5a23a", "#d63a3a", "#8a4fd8", "#1aa3d6", "#e0559a", "#6c757d"];
const TIPOS: [Grafico["tipo"], string][] = [["colunas", "Colunas"], ["barras", "Barras"], ["linhas", "Linhas"], ["pizza", "Pizza"]];

function Um(props: { g: GraficoTela; aba: number; mudou: () => void; avisar: (t: string) => void }) {
  let tela!: HTMLCanvasElement;
  let chart: Chart | undefined;
  const [pos, setPos] = createSignal({ x: props.g.grafico.x, y: props.g.grafico.y, largura: props.g.grafico.largura, altura: props.g.grafico.altura });
  createEffect(on(() => props.g.grafico, (g) => setPos({ x: g.x, y: g.y, largura: g.largura, altura: g.altura })));

  const desenhar = () => {
    const g = props.g;
    const pizza = g.grafico.tipo === "pizza";
    const dados = {
      labels: g.rotulos,
      datasets: g.series.map(([nome, valores], i) => ({
        label: nome, data: valores,
        backgroundColor: pizza ? g.rotulos.map((_, j) => CORES[j % CORES.length]) : CORES[i % CORES.length],
        borderColor: pizza ? "#fff" : CORES[i % CORES.length], borderWidth: pizza ? 1 : 2, tension: 0.25,
      })),
    };
    const tipo = ({ colunas: "bar", barras: "bar", linhas: "line", pizza: "pie" } as const)[g.grafico.tipo];
    const opcoes: any = {
      responsive: false, maintainAspectRatio: false, animation: false,
      indexAxis: g.grafico.tipo === "barras" ? "y" : "x",
      plugins: { legend: { display: g.series.length > 1 || pizza, position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } } },
      scales: pizza ? {} : { x: { grid: { display: false } }, y: { beginAtZero: true } },
      locale: "pt-BR",
    };
    if (chart && (chart.config as any).type === tipo) {
      chart.data = dados as any;
      chart.options = opcoes;
      chart.resize(pos().largura - 2, pos().altura - 38);
      chart.update();
    } else {
      chart?.destroy();
      tela.width = pos().largura - 2;
      tela.height = pos().altura - 38;
      chart = new Chart(tela, { type: tipo, data: dados as any, options: opcoes });
    }
  };
  onMount(desenhar);
  createEffect(on(() => props.g, desenhar, { defer: true }));
  onCleanup(() => chart?.destroy());

  const salvar = async (mud: Partial<Grafico>) => {
    try { await excelApi.mudarGrafico(props.aba, { ...props.g.grafico, ...pos(), ...mud }); props.mudou(); } catch (e) { props.avisar(String(e)); }
  };
  const arrastar = (ev: MouseEvent, tipo: "mover" | "tamanho") => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    const ini = { mx: ev.clientX, my: ev.clientY, ...pos() };
    const mover = (e: MouseEvent) => {
      const dx = e.clientX - ini.mx, dy = e.clientY - ini.my;
      if (tipo === "mover") setPos({ ...pos(), x: Math.max(0, ini.x + dx), y: Math.max(0, ini.y + dy) });
      else { setPos({ ...pos(), largura: Math.max(220, ini.largura + dx), altura: Math.max(160, ini.altura + dy) }); chart?.resize(pos().largura - 2, pos().altura - 38); }
    };
    const soltar = () => { window.removeEventListener("mousemove", mover); window.removeEventListener("mouseup", soltar); salvar({}); };
    window.addEventListener("mousemove", mover);
    window.addEventListener("mouseup", soltar);
  };

  return (
    <div class="grafico" style={{ left: `${pos().x}px`, top: `${pos().y}px`, width: `${pos().largura}px`, height: `${pos().altura}px` }}
      onMouseDown={(e) => e.stopPropagation()} onDblClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <div class="topo-grafico" onMouseDown={(e) => (e.target as HTMLElement).tagName === "DIV" && arrastar(e, "mover")} title="Arraste para mover">
        <input value={props.g.grafico.titulo} placeholder="Título do gráfico" aria-label="Título do gráfico" onChange={(e) => salvar({ titulo: e.currentTarget.value })} />
        <select aria-label="Tipo de gráfico" value={props.g.grafico.tipo} onChange={(e) => salvar({ tipo: e.currentTarget.value as Grafico["tipo"] })}>
          <For each={TIPOS}>{([v, n]) => <option value={v}>{n}</option>}</For>
        </select>
        <button aria-label="Apagar gráfico" title="Apagar gráfico" onClick={async () => { await excelApi.apagarGrafico(props.aba, props.g.grafico.id); props.mudou(); }}>✕</button>
      </div>
      <div class="titulo-grafico">{props.g.grafico.titulo}</div>
      <canvas ref={tela} />
      <span class="alca-grafico" onMouseDown={(e) => arrastar(e, "tamanho")} title="Arraste para mudar o tamanho" />
    </div>
  );
}

export default function Graficos(props: { aba: number; versao: number; mudou: () => void; avisar: (t: string) => void }) {
  const [lista] = createResource(() => [props.aba, props.versao] as const, ([a]) => excelApi.graficos(a).catch(() => []));
  return <For each={lista() ?? []}>{(g) => <Um g={g} aba={props.aba} mudou={props.mudou} avisar={props.avisar} />}</For>;
}