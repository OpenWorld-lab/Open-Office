import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { APPS, appPorId, icone } from "../apps";
import { api, dentroDoApp } from "../api";
import { quandoFoi } from "../kit/tempo";
import Busca from "./Busca";
import Configuracoes from "./Configuracoes";
import "./launcher.css";

export default function Launcher() {
  const [info] = createResource(() => api.info().catch(() => null));
  const [recentes, { refetch: recarregarRecentes }] = createResource(() => api.recentes().catch(() => []));
  const abrir = (app: string, item: number | null = null, tipo: "nota" | "lista" | "tarefa" | "evento" | null = null) =>
    api.abrirApp(app, item, tipo).catch(() => {});
  const [config, setConfig] = createSignal(false);
  const [atualizacao, setAtualizacao] = createSignal<string | null>(null);
  let campo: HTMLInputElement | undefined;

  const atalho = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      campo?.focus();
      campo?.select();
    }
  };
  const aoVoltar = () => recarregarRecentes();
  onMount(async () => {
    api.atualizacaoPronta().then(setAtualizacao).catch(() => {});
    if (dentroDoApp) {
      const { listen } = await import("@tauri-apps/api/event");
      const parar = await listen<string>("atualizacao-pronta", (e) => setAtualizacao(e.payload));
      onCleanup(parar);
    }
    window.addEventListener("keydown", atalho);
    window.addEventListener("focus", aoVoltar);
  });
  onCleanup(() => {
    window.removeEventListener("keydown", atalho);
    window.removeEventListener("focus", aoVoltar);
  });

  return (
    <main class="launcher page-enter">
      <header class="topo">
        <img class="marca" src={icone("open-office")} alt="" />
        <h1>Open Office</h1>
        <Busca ref={(el) => (campo = el)} abrir={abrir} />
        <button class="icone-botao" onClick={() => setConfig(true)} title="Configurações" aria-label="Configurações">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path fill="currentColor" d="M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm7.43-2.53a7.8 7.8 0 0 0 0-1.94l2.11-1.65a.5.5 0 0 0 .12-.64l-2-3.46a.5.5 0 0 0-.61-.22l-2.49 1a7.3 7.3 0 0 0-1.68-.98l-.38-2.65A.49.49 0 0 0 14 2h-4a.49.49 0 0 0-.49.42l-.38 2.65c-.61.25-1.17.58-1.68.98l-2.49-1a.5.5 0 0 0-.61.22l-2 3.46a.49.49 0 0 0 .12.64l2.11 1.65a7.8 7.8 0 0 0 0 1.94l-2.11 1.65a.5.5 0 0 0-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1c.51.4 1.07.73 1.68.98l.38 2.65c.04.24.25.42.49.42h4c.24 0 .45-.18.49-.42l.38-2.65c.61-.25 1.17-.58 1.68-.98l2.49 1c.22.08.49 0 .61-.22l2-3.46a.5.5 0 0 0-.12-.64l-2.11-1.65Z" />
          </svg>
        </button>
      </header>

      <p class="micro-label">Recentes</p>
      <Show
        when={(recentes() ?? []).length > 0}
        fallback={<p class="vazio">Nada aberto ainda. As notas e listas que você abrir aparecem aqui.</p>}
      >
        <ul class="recentes">
          <For each={recentes()}>
            {(r) => (
              <li>
                <button class="recente" title={r.caminho ?? undefined} onClick={() => r.caminho ? api.abrirApp(r.app, null, null, r.caminho).catch(() => {}) : abrir(r.app, r.item_id, r.app === "open-tasks" ? "lista" : "nota")}>
                  <img src={icone(r.app)} alt="" />
                  <span class="titulo">{r.titulo || "Sem título"}</span>
                  <span class="meta">
                    {appPorId(r.app)?.nome} · {quandoFoi(r.aberto_em)}
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <p class="micro-label">Apps</p>
      <section class="grade">
        <For each={APPS}>
          {(app) => (
            <button class="app card" disabled={!app.pronto} title={app.pronto ? `Abrir ${app.nome}` : "Em breve"} onClick={() => abrir(app.id)}>
              <img src={icone(app.id)} alt="" />
              <span class="nome">{app.nome}</span>
              <span class="desc">{app.descricao}</span>
              <Show when={!app.pronto}>
                <span class="pill embreve">Em breve</span>
              </Show>
            </button>
          )}
        </For>
      </section>

      <Show when={atualizacao()}>
        {(v) => <p class="atualizacao" role="status">A versão {v()} já foi baixada. Ela entra quando você fechar o Open Office.</p>}
      </Show>

      <Show when={config()}>
        <Configuracoes info={info() ?? null} fechar={() => setConfig(false)} />
      </Show>
    </main>
  );
}