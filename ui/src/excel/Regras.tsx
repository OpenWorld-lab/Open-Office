import { For, Show, createResource, createSignal } from "solid-js";
import { excelApi, type Area, type Regra, type TipoRegra } from "./api";
import { intervaloTexto } from "./enderecos";

const TIPOS: [TipoRegra, string][] = [
  ["maior", "Maior que"], ["menor", "Menor que"], ["entre", "Entre"], ["igual", "Igual a"], ["contem", "Texto que contém"], ["duplicado", "Valores repetidos"],
];
const CORES: [string, string, string][] = [
  ["Vermelho claro", "#ffc7ce", "#9c0006"], ["Amarelo", "#ffeb9c", "#9c5700"], ["Verde", "#c6efce", "#006100"], ["Azul", "#cfe2ff", "#0b3d91"], ["Só texto vermelho", "", "#c00000"],
];

export function descrever(r: Regra): string {
  const t = TIPOS.find(([v]) => v === r.tipo)?.[1] ?? r.tipo;
  const v = r.tipo === "duplicado" ? "" : r.tipo === "entre" ? ` ${r.a} e ${r.b}` : ` ${r.a}`;
  return `${intervaloTexto(r.area)}: ${t}${v}`;
}

/** Formatação condicional: pinta as células da seleção que cumprem a regra. */
export default function Regras(props: { aba: number; area: Area; fechar: () => void; mudou: () => void; avisar: (t: string) => void }) {
  const [regras, { refetch }] = createResource(() => excelApi.regras(props.aba));
  const [tipo, setTipo] = createSignal<TipoRegra>("maior");
  const [a, setA] = createSignal("");
  const [b, setB] = createSignal("");
  const [cor, setCor] = createSignal(0);
  const gravar = async (lista: Regra[]) => { await excelApi.definirRegras(props.aba, lista); await refetch(); props.mudou(); };
  const adicionar = async () => {
    if (tipo() !== "duplicado" && !a().trim()) { props.avisar("Escreva o valor da regra."); return; }
    if (tipo() === "entre" && !b().trim()) { props.avisar("Escreva os dois valores."); return; }
    const [, fundo, texto] = CORES[cor()];
    await gravar([...(regras() ?? []), { area: props.area, tipo: tipo(), a: a().trim(), b: b().trim(), fundo: fundo || null, cor: texto }]);
    setA(""); setB("");
  };
  return (
    <div class="painel-regras card" role="dialog" aria-label="Formatação condicional" onKeyDown={(e) => e.key === "Escape" && props.fechar()}>
      <header><b>Realçar células</b><button class="mini" aria-label="Fechar" onClick={props.fechar}>✕</button></header>
      <p class="dica">Vale para <b>{intervaloTexto(props.area)}</b>. Cada regra pinta as células que a cumprem; a primeira regra que bate ganha.</p>
      <div class="linha-regra">
        <select class="campo" aria-label="Tipo de regra" value={tipo()} onChange={(e) => setTipo(e.currentTarget.value as TipoRegra)}>
          <For each={TIPOS}>{([v, n]) => <option value={v}>{n}</option>}</For>
        </select>
        <Show when={tipo() !== "duplicado"}>
          <input class="campo" aria-label="Valor" placeholder={tipo() === "contem" ? "texto" : "valor"} value={a()} onInput={(e) => setA(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && adicionar()} />
        </Show>
        <Show when={tipo() === "entre"}>
          <span>e</span>
          <input class="campo" aria-label="Segundo valor" placeholder="valor" value={b()} onInput={(e) => setB(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && adicionar()} />
        </Show>
      </div>
      <div class="cores-regra" role="radiogroup" aria-label="Cor">
        <For each={CORES}>{([n, f, t], i) => (
          <button role="radio" aria-checked={cor() === i()} classList={{ ligado: cor() === i() }} style={{ background: f || "#fff", color: t }} title={n} onClick={() => setCor(i())}>Abc</button>
        )}</For>
      </div>
      <button class="botao primario" onClick={adicionar}>Adicionar regra</button>
      <Show when={(regras() ?? []).length}>
        <h3 class="micro-label">Regras desta aba</h3>
        <ul class="lista-regras">
          <For each={regras()}>{(r, i) => (
            <li><span class="amostra-regra" style={{ background: r.fundo ?? "#fff", color: r.cor ?? "inherit" }}>Abc</span><span>{descrever(r)}</span>
              <button class="mini" aria-label={`Apagar regra ${descrever(r)}`} onClick={() => gravar(regras()!.filter((_, j) => j !== i()))}>✕</button></li>
          )}</For>
        </ul>
      </Show>
    </div>
  );
}