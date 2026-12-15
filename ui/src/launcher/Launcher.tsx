import { For, Show, createResource } from "solid-js";
import { invoke } from "@tauri-apps/api/core";
import { APPS, icone } from "../apps";
import "./launcher.css";

type Info = { versao: string; pasta_dados: string; versao_banco: number };

export default function Launcher() {
  const [info] = createResource(() => invoke<Info>("info").catch(() => null));
  return (
    <main class="launcher page-enter">
      <header class="topo">
        <img class="marca" src={icone("open-office")} alt="" />
        <div>
          <h1>Open Office</h1>
          <p class="sub">Seus apps de produtividade, no seu computador.</p>
        </div>
      </header>
      <p class="micro-label">Apps</p>
      <section class="grade">
        <For each={APPS}>
          {(app) => (
            <button class="app card" disabled={!app.pronto} title={app.pronto ? `Abrir ${app.nome}` : "Em breve"}>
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
      <footer class="rodape">
        <Show when={info()} fallback={<span>Rodando fora do app</span>}>
          {(i) => <span>Versão {i().versao} · banco v{i().versao_banco}</span>}
        </Show>
      </footer>
    </main>
  );
}