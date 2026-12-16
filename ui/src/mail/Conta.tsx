import { Show, createSignal, onMount } from "solid-js";
import { ask } from "@tauri-apps/plugin-dialog";
import { mailApi, type Conta, type Seguranca } from "./api";

const VAZIA: Conta = { id: 0, nome: "", email: "", usuario: "", imap_host: "", imap_porta: 993, imap_seguranca: "tls", smtp_host: "", smtp_porta: 465, smtp_seguranca: "tls", assinatura: "" };

/** Adicionar ou configurar uma conta. Salvar confere entrada e saída antes de guardar. */
export default function ContaDialogo(props: { conta: Conta | null; fechar: () => void; salvo: (id: number) => void; apagada: () => void }) {
  let dlg: HTMLDialogElement | undefined;
  const [k, setK] = createSignal<Conta>({ ...(props.conta ?? VAZIA) });
  const [senha, setSenha] = createSignal("");
  const [avancado, setAvancado] = createSignal(false);
  const [salvando, setSalvando] = createSignal(false);
  const [erro, setErro] = createSignal("");
  const nova = !props.conta;
  onMount(() => dlg?.showModal());
  const mudar = (p: Partial<Conta>) => setK((x) => ({ ...x, ...p }));

  const sugerir = async () => {
    if (!nova || !k().email.includes("@")) return;
    const s = await mailApi.sugerir(k().email).catch(() => null);
    if (s) setK((x) => ({ ...s, nome: x.nome, assinatura: x.assinatura }));
  };
  const salvar = async (e: Event) => {
    e.preventDefault();
    setErro("");
    if (nova && !senha()) { setErro("Falta a senha."); return; }
    setSalvando(true);
    try {
      const id = await mailApi.salvarConta(k(), senha() || null);
      dlg?.close();
      props.salvo(id);
    } catch (x) {
      setErro(String(x));
      if (!avancado() && /servidor|não respondeu|não achei/.test(String(x))) setAvancado(true);
    } finally {
      setSalvando(false);
    }
  };
  const apagar = async () => {
    if (!(await ask(`Tirar a conta ${k().email} do Open Mail? As mensagens guardadas aqui somem; no servidor nada muda.`, { title: "Open Mail", kind: "warning", okLabel: "Tirar", cancelLabel: "Cancelar" }))) return;
    await mailApi.apagarConta(k().id);
    dlg?.close();
    props.apagada();
  };
  const Seg = (p: { valor: Seguranca; mudar: (v: Seguranca) => void; rotulo: string; starttls?: boolean }) => (
    <select class="campo" aria-label={p.rotulo} value={p.valor} onChange={(e) => p.mudar(e.currentTarget.value as Seguranca)}>
      <option value="tls">TLS</option>
      <Show when={p.starttls}><option value="starttls">STARTTLS</option></Show>
      <option value="nenhuma">Nenhuma (só neste computador)</option>
    </select>
  );

  return (
    <dialog ref={dlg} class="mail-dialogo card" onCancel={(e) => { e.preventDefault(); if (!salvando()) { dlg?.close(); props.fechar(); } }}>
      <form onSubmit={salvar}>
        <h2>{nova ? "Adicionar conta" : "Configurar conta"}</h2>
        <fieldset disabled={salvando()}>
          <label class="campo-rotulo">Seu nome<input class="campo" aria-label="Seu nome" value={k().nome} placeholder="Como aparece para quem recebe" onInput={(e) => mudar({ nome: e.currentTarget.value })} ref={(el) => nova && setTimeout(() => el.focus())} /></label>
          <label class="campo-rotulo">E-mail<input class="campo" type="email" aria-label="E-mail" value={k().email} disabled={!nova} onInput={(e) => mudar({ email: e.currentTarget.value })} onBlur={sugerir} required /></label>
          <label class="campo-rotulo">{nova ? "Senha" : "Senha nova (deixe vazio para manter)"}
            <input class="campo" type="password" aria-label="Senha" autocomplete="off" value={senha()} onInput={(e) => setSenha(e.currentTarget.value)} />
          </label>
          <p class="dica">Muitos provedores pedem uma <strong>senha de app</strong>, criada nas configurações de segurança da conta, e que o acesso por IMAP esteja ligado.</p>
          <button type="button" class="botao fantasma alternar" aria-expanded={avancado()} onClick={() => setAvancado(!avancado())}>{avancado() ? "▾" : "▸"} Servidores</button>
          <Show when={avancado()}>
            <div class="servidores">
              <label class="campo-rotulo">Usuário<input class="campo" aria-label="Usuário" value={k().usuario} onInput={(e) => mudar({ usuario: e.currentTarget.value })} /></label>
              <div class="linha-srv">
                <label class="campo-rotulo largo">Entrada (IMAP)<input class="campo" aria-label="Servidor de entrada" value={k().imap_host} onInput={(e) => mudar({ imap_host: e.currentTarget.value.trim() })} /></label>
                <label class="campo-rotulo">Porta<input class="campo" type="number" aria-label="Porta de entrada" value={k().imap_porta} onInput={(e) => mudar({ imap_porta: Number(e.currentTarget.value) })} /></label>
                <label class="campo-rotulo">Segurança<Seg rotulo="Segurança de entrada" valor={k().imap_seguranca} mudar={(v) => mudar({ imap_seguranca: v })} /></label>
              </div>
              <div class="linha-srv">
                <label class="campo-rotulo largo">Saída (SMTP)<input class="campo" aria-label="Servidor de saída" value={k().smtp_host} onInput={(e) => mudar({ smtp_host: e.currentTarget.value.trim() })} /></label>
                <label class="campo-rotulo">Porta<input class="campo" type="number" aria-label="Porta de saída" value={k().smtp_porta} onInput={(e) => mudar({ smtp_porta: Number(e.currentTarget.value) })} /></label>
                <label class="campo-rotulo">Segurança<Seg rotulo="Segurança de saída" starttls valor={k().smtp_seguranca} mudar={(v) => mudar({ smtp_seguranca: v })} /></label>
              </div>
            </div>
          </Show>
          <label class="campo-rotulo">Assinatura<textarea class="campo" rows={3} aria-label="Assinatura" value={k().assinatura} placeholder="Vai no fim das mensagens novas" onInput={(e) => mudar({ assinatura: e.currentTarget.value })} /></label>
        </fieldset>
        <Show when={erro()}><p class="erro" role="alert">{erro()}</p></Show>
        <footer>
          <Show when={!nova}><button type="button" class="botao perigo" onClick={apagar} disabled={salvando()}>Tirar conta</button></Show>
          <span class="espaco" />
          <button type="button" class="botao fantasma" disabled={salvando()} onClick={() => { dlg?.close(); props.fechar(); }}>Cancelar</button>
          <button type="submit" class="botao primario" disabled={salvando()}>{salvando() ? "Conectando…" : nova ? "Conectar" : "Salvar"}</button>
        </footer>
      </form>
    </dialog>
  );
}