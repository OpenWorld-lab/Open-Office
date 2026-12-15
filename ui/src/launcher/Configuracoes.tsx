import { For, createSignal, onMount } from "solid-js";
import { api, type Info } from "../api";
import { TEMAS, aplicarTema, eTema, type Tema } from "../kit/tema";

export default function Configuracoes(props: { info: Info | null; fechar: () => void }) {
  const [tema, setTema] = createSignal<Tema>("sistema");
  const [bandeja, setBandeja] = createSignal(true);
  let dialogo: HTMLDialogElement | undefined;

  onMount(async () => {
    dialogo?.showModal();
    const salvo = await api.configLer("tema").catch(() => null);
    if (eTema(salvo)) setTema(salvo);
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
    </dialog>
  );
}