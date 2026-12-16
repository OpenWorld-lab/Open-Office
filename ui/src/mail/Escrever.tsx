import { For, Show, createSignal, onMount } from "solid-js";
import { ask, open } from "@tauri-apps/plugin-dialog";
import Icone from "../kit/Icone";
import { mailApi, type Conta } from "./api";

export type Inicio = { para: string; cc: string; assunto: string; texto: string; responde_a: number | null };

const nomeDoArquivo = (c: string) => c.split(/[\\/]/).pop() ?? c;

export default function Escrever(props: { conta: Conta; inicio: Inicio; fechar: () => void; enviado: (aviso: string) => void }) {
  let dlg: HTMLDialogElement | undefined;
  let corpo: HTMLTextAreaElement | undefined;
  const [para, setPara] = createSignal(props.inicio.para);
  const [cc, setCc] = createSignal(props.inicio.cc);
  const [cco, setCco] = createSignal("");
  const [verCopias, setVerCopias] = createSignal(!!props.inicio.cc);
  const [assunto, setAssunto] = createSignal(props.inicio.assunto);
  const [texto, setTexto] = createSignal(props.inicio.texto);
  const [anexos, setAnexos] = createSignal<string[]>([]);
  const [enviando, setEnviando] = createSignal(false);
  const [erro, setErro] = createSignal("");
  const mexeu = () => para() !== props.inicio.para || assunto() !== props.inicio.assunto || texto() !== props.inicio.texto || anexos().length > 0;

  onMount(() => {
    dlg?.showModal();
    // resposta: cursor no começo do texto; nova: no "Para"
    setTimeout(() => {
      if (props.inicio.para) { corpo?.focus(); corpo?.setSelectionRange(0, 0); corpo!.scrollTop = 0; }
      else (dlg?.querySelector("input[aria-label='Para']") as HTMLInputElement | null)?.focus();
    });
  });
  const fechar = async () => {
    if (enviando()) return;
    if (mexeu() && !(await ask("Descartar esta mensagem?", { title: "Open Mail", kind: "warning", okLabel: "Descartar", cancelLabel: "Continuar escrevendo" }))) return;
    dlg?.close();
    props.fechar();
  };
  const anexar = async () => {
    const r = await open({ multiple: true });
    if (!r) return;
    const novos = Array.isArray(r) ? r : [r];
    setAnexos((a) => [...a, ...novos.filter((x) => !a.includes(x))]);
  };
  const enviar = async () => {
    if (enviando()) return;
    setErro("");
    if (!para().trim() && !cc().trim() && !cco().trim()) { setErro("Diga para quem vai a mensagem."); return; }
    if (!assunto().trim() && !(await ask("Mandar sem assunto?", { title: "Open Mail", okLabel: "Mandar", cancelLabel: "Voltar" }))) return;
    setEnviando(true);
    try {
      await mailApi.enviar(props.conta.id, { para: para(), cc: cc(), cco: cco(), assunto: assunto(), texto: texto(), anexos: anexos(), responde_a: props.inicio.responde_a });
      dlg?.close();
      props.enviado("Mensagem enviada.");
    } catch (e) {
      setErro(String(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <dialog ref={dlg} class="mail-dialogo escrever-dlg card" aria-label="Nova mensagem"
      onCancel={(e) => { e.preventDefault(); fechar(); }}
      onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); enviar(); } }}>
      <header>
        <h2>{props.inicio.responde_a ? "Responder" : "Nova mensagem"}</h2>
        <span class="espaco" />
        <span class="de">De: {props.conta.email}</span>
        <button class="mini" aria-label="Fechar" onClick={fechar}><Icone nome="fechar" tamanho={14} /></button>
      </header>
      <fieldset disabled={enviando()}>
        <div class="linha-dest">
          <input class="campo" aria-label="Para" placeholder="Para" value={para()} onInput={(e) => setPara(e.currentTarget.value)} />
          <Show when={!verCopias()}><button class="botao fantasma" onClick={() => setVerCopias(true)}>Cc/Cco</button></Show>
        </div>
        <Show when={verCopias()}>
          <input class="campo" aria-label="Cc" placeholder="Cc" value={cc()} onInput={(e) => setCc(e.currentTarget.value)} />
          <input class="campo" aria-label="Cco" placeholder="Cco (ninguém vê)" value={cco()} onInput={(e) => setCco(e.currentTarget.value)} />
        </Show>
        <input class="campo" aria-label="Assunto" placeholder="Assunto" value={assunto()} onInput={(e) => setAssunto(e.currentTarget.value)} />
        <textarea ref={corpo} class="campo corpo-escrever" aria-label="Texto da mensagem" value={texto()} onInput={(e) => setTexto(e.currentTarget.value)} />
        <Show when={anexos().length}>
          <div class="anexos-msg">
            <For each={anexos()}>{(a) => (
              <span class="anexo">📎 {nomeDoArquivo(a)}<button class="mini" aria-label={`Tirar ${nomeDoArquivo(a)}`} onClick={() => setAnexos((x) => x.filter((y) => y !== a))}><Icone nome="fechar" tamanho={11} /></button></span>
            )}</For>
          </div>
        </Show>
      </fieldset>
      <Show when={erro()}><p class="erro" role="alert">{erro()}</p></Show>
      <footer>
        <button class="botao primario" onClick={enviar} disabled={enviando()} title="Enviar (Ctrl+Enter)">{enviando() ? "Enviando…" : "Enviar"}</button>
        <button class="botao fantasma" onClick={anexar} disabled={enviando()}>📎 Anexar</button>
        <span class="espaco" />
        <button class="botao fantasma" onClick={fechar} disabled={enviando()}>Descartar</button>
      </footer>
    </dialog>
  );
}