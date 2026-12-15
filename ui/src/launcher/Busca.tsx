import { For, Show, createResource, createSignal } from "solid-js";
import { api } from "../api";
import { appPorId, icone } from "../apps";
import { partesDoTrecho, porApp } from "./trecho";

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

export default function Busca(props: { ref: (el: HTMLInputElement) => void; abrir: (app: string, item: number, tipo: "nota" | "tarefa" | "evento") => void }) {
  const [texto, setTexto] = createSignal("");
  const [consulta, setConsulta] = createSignal("");
  let espera: ReturnType<typeof setTimeout> | undefined;

  const digitar = (v: string) => {
    setTexto(v);
    clearTimeout(espera);
    espera = setTimeout(() => setConsulta(v.trim()), 150);
  };
  const limpar = () => {
    clearTimeout(espera);
    setTexto("");
    setConsulta("");
  };
  const [achados] = createResource(consulta, (q) => api.buscar(q).catch(() => []));

  return (
    <div class="busca">
      <svg class="lupa" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path fill="currentColor" d="M10 2a8 8 0 0 1 6.32 12.9l5.39 5.4-1.41 1.4-5.4-5.39A8 8 0 1 1 10 2Zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12Z" />
      </svg>
      <input
        ref={props.ref}
        type="search"
        placeholder="Buscar em notas, tarefas e eventos"
        aria-label="Buscar em notas, tarefas e eventos"
        value={texto()}
        onInput={(e) => digitar(e.currentTarget.value)}
        onKeyDown={(e) => e.key === "Escape" && limpar()}
      />
      <kbd>{MAC ? "⌘K" : "Ctrl K"}</kbd>
      <Show when={consulta()}>
        <div class="resultados card" role="listbox">
          <Show
            when={(achados() ?? []).length > 0}
            fallback={<p class="vazio">{achados.loading ? "Buscando…" : `Nada encontrado para “${consulta()}”.`}</p>}
          >
            <For each={porApp(achados() ?? [])}>
              {([app, itens]) => (
                <section>
                  <p class="micro-label">
                    <img src={icone(app)} alt="" /> {appPorId(app)?.nome ?? app}
                  </p>
                  <For each={itens}>
                    {(a) => (
                      <button class="achado" role="option" onClick={() => { limpar(); props.abrir(a.app, a.item_id, a.app === "open-tasks" ? "tarefa" : a.app === "open-calendar" ? "evento" : "nota"); }}>
                        <span class="titulo">{a.titulo || "Sem título"}</span>
                        <span class="trecho">
                          <For each={partesDoTrecho(a.trecho)}>
                            {(p) => (p.destaque ? <mark>{p.texto}</mark> : p.texto)}
                          </For>
                        </span>
                      </button>
                    )}
                  </For>
                </section>
              )}
            </For>
          </Show>
        </div>
      </Show>
    </div>
  );
}