import { For, Show, createResource, createSignal, onMount } from "solid-js";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { api, type Info } from "../api";
import { TEMAS, aplicarTema, eTema, type Tema } from "../kit/tema";
import { CREDITOS } from "./licencas";
import { mailApi } from "../mail/api";

export default function Configuracoes(props: { info: Info | null; fechar: () => void }) {
  const [tema, setTema] = createSignal<Tema>("escuro");
  const [bandeja, setBandeja] = createSignal(true);
  const [copias, { refetch: recarregarCopias }] = createResource(() => api.backups().catch(() => []));
  const [msg, setMsg] = createSignal("");
  const hoje = () => new Date().toLocaleDateString("sv-SE");
  const dataBonita = (dia: string) => new Date(`${dia}T12:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
  const tentar = async (fazer: () => Promise<unknown>) => {
    try { await fazer(); } catch (e) { setMsg(String(e)); }
  };
  const fazerBackup = () => tentar(async () => {
    const destino = await save({ defaultPath: `open-office-${hoje()}.db`, filters: [{ name: "Backup do Open Office", extensions: ["db"] }] });
    if (!destino) return;
    await api.fazerBackup(destino);
    setMsg("Backup salvo. As imagens das notas ficam na pasta anexos, dentro da pasta de dados.");
  });
  const restaurar = (origem?: string) => tentar(async () => {
    const arquivo = origem ?? (await open({ filters: [{ name: "Backup do Open Office", extensions: ["db"] }] }));
    if (typeof arquivo !== "string") return;
    const ok = await ask("Suas notas e tarefas de agora vão ser trocadas pelas do backup. Antes, o Open Office guarda uma cópia do que está aqui agora, na pasta backups.", {
      title: "Restaurar este backup?", kind: "warning", okLabel: "Restaurar", cancelLabel: "Cancelar",
    });
    if (!ok) return;
    await api.restaurar(arquivo);
  });
  let dialogo: HTMLDialogElement | undefined;

  onMount(async () => {
    dialogo?.showModal();
    const salvo = await api.configLer("tema").catch(() => null);
    if (eTema(salvo)) setTema(salvo);
    recarregarCopias();
    setBandeja((await api.configLer("bandeja").catch(() => null)) !== "nao");
  });

  const escolher = (t: Tema) => {
    setTema(t);
    aplicarTema(t);
    api.configGravar("tema", t).catch(() => {});
    localStorage.setItem("tema", t); // avisa as outras janelas
  };

  return (
    <dialog ref={dialogo} class="config card" onClose={props.fechar} onClick={(e) => e.target === dialogo && dialogo?.close()}>
      <header>
        <h2>Configurações</h2>
        <button class="icone-botao" onClick={() => dialogo?.close()} aria-label="Fechar">✕</button>
      </header>

      <section>
        <h3>Tema</h3>
        <div class="segmentado" role="radiogroup" aria-label="Tema">
          <For each={TEMAS}>
            {(t) => (
              <button role="radio" aria-checked={tema() === t.valor} classList={{ ativo: tema() === t.valor }} onClick={() => escolher(t.valor)}>
                {t.nome}
              </button>
            )}
          </For>
        </div>
      </section>

      <section>
        <h3>Backup</h3>
        <p class="sub">Todo dia, na primeira vez que abre, o Open Office guarda uma cópia. Ficam as 7 mais novas.</p>
        <div class="botoes">
          <button class="botao" onClick={fazerBackup}>Fazer backup agora</button>
          <button class="botao fantasma" onClick={() => restaurar()}>Restaurar de um arquivo…</button>
        </div>
        <Show when={(copias() ?? []).length > 0}>
          <ul class="copias">
            <For each={copias()}>
              {(c) => (
                <li>
                  <span>{dataBonita(c.dia)}</span>
                  <span class="tam">{(c.tamanho / 1024).toFixed(0)} KB</span>
                  <button class="botao fantasma" onClick={() => restaurar(c.arquivo)}>Restaurar</button>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={msg()}><p class="sub msg" role="status">{msg()}</p></Show>
      </section>

      <section>
        <h3>Ao fechar</h3>
        <label class="opcao">
          <input type="checkbox" checked={bandeja()}
            onChange={(e) => { setBandeja(e.currentTarget.checked); api.configGravar("bandeja", e.currentTarget.checked ? "sim" : "nao").catch(() => {}); }} />
          Continuar rodando na bandeja, para os lembretes chegarem
        </label>
      </section>

      <section>
        <h3>Pasta de dados</h3>
        <p class="sub">Suas notas, tarefas e backups ficam aqui.</p>
        <code class="caminho">{props.info?.pasta_dados ?? "Disponível dentro do app"}</code>
      </section>

      <section>
        <h3>Sobre</h3>
        <p class="sub">
          Open Office {props.info ? `versão ${props.info.versao}` : ""} · parte do Open World. Código aberto, sob MIT ou Apache 2.0.
        </p>
      </section>

      <section>
        <h3>Licenças</h3>
        <p class="sub">O Open Office é feito sobre estes projetos de código aberto. Obrigado a quem cuida deles.</p>
        <details class="licencas">
          <summary>Ver os {CREDITOS.length} projetos</summary>
          <ul>
            <For each={CREDITOS}>
              {(c) => (
                <li>
                  <a href={c.link} onClick={(e) => { e.preventDefault(); mailApi.abrirLink(c.link).catch((err) => setMsg(String(err))); }}>{c.nome}</a>
                  <span class="sub">{c.uso} · {c.licenca}</span>
                </li>
              )}
            </For>
          </ul>
        </details>
      </section>
    </dialog>
  );
}