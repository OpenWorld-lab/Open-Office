import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { excelApi } from "./api";

/** Lista de valores de uma coluna do filtro, com caixas para escolher o que fica à vista. */
export default function FiltroMenu(props: {
  aba: number; c: number; x: number; y: number; marcados: string[] | null;
  aplicar: (valores: string[] | null) => void; fechar: () => void;
}) {
  let caixa!: HTMLDivElement;
  const [valores] = createResource(() => excelApi.valoresFiltro(props.aba, props.c));
  const chave = (s: string) => s.toLowerCase();
  const [escolha, setEscolha] = createSignal<Set<string> | null>(props.marcados ? new Set(props.marcados.map(chave)) : null);
  const [busca, setBusca] = createSignal("");
  const marcado = (v: string) => escolha()?.has(chave(v)) ?? true;
  const lista = () => (valores() ?? []).filter((v) => !busca() || (v || "(vazias)").toLowerCase().includes(busca().toLowerCase()));
  const tudo = () => (valores() ?? []).every(marcado);
  const trocar = (v: string) => {
    const s = new Set(escolha() ?? (valores() ?? []).map(chave));
    s.has(chave(v)) ? s.delete(chave(v)) : s.add(chave(v));
    setEscolha(s);
  };
  const ok = () => {
    const todos = valores() ?? [];
    if (tudo()) return props.aplicar(null);
    props.aplicar(todos.filter(marcado));
  };
  const fora = (e: MouseEvent) => { if (!caixa.contains(e.target as Node)) props.fechar(); };
  onMount(() => { setTimeout(() => document.addEventListener("mousedown", fora)); });
  onCleanup(() => document.removeEventListener("mousedown", fora));
  return (
    <div ref={caixa} class="menu-filtro card" role="dialog" aria-label="Filtrar coluna"
      style={{ left: `${Math.min(props.x, window.innerWidth - 260)}px`, top: `${Math.min(props.y, window.innerHeight - 380)}px` }}
      onKeyDown={(e) => { if (e.key === "Escape") props.fechar(); if (e.key === "Enter") ok(); }}>
      <input class="campo" placeholder="Procurar…" aria-label="Procurar valor" value={busca()} onInput={(e) => setBusca(e.currentTarget.value)} ref={(el) => setTimeout(() => el.focus())} />
      <div class="valores-filtro">
        <label class="todos"><input type="checkbox" checked={tudo()} onChange={() => setEscolha(tudo() ? new Set() : null)} /> (Selecionar tudo)</label>
        <Show when={!valores.loading} fallback={<p class="dica">Carregando…</p>}>
          <For each={lista()}>{(v) => <label><input type="checkbox" checked={marcado(v)} onChange={() => trocar(v)} /> {v || "(Vazias)"}</label>}</For>
        </Show>
      </div>
      <footer>
        <button class="botao fantasma" onClick={() => props.aplicar(null)}>Limpar filtro</button>
        <button class="botao primario" disabled={!!escolha() && escolha()!.size === 0} onClick={ok}>OK</button>
      </footer>
    </div>
  );
}