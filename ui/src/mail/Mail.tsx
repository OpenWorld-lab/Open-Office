import { For, Show, createEffect, createResource, createSignal, on, onCleanup, onMount } from "solid-js";
import { ask, save } from "@tauri-apps/plugin-dialog";
import Icone from "../kit/Icone";
import { mailApi, type Aberta, type Conta, type Pasta, type Resumo } from "./api";
import { assuntoEncaminhar, assuntoResposta, citar, dataCurta, dataLonga, nomeCurto, paginaSegura, partes, responderTodos, tamanho, textoDoHtml, textoEncaminhado } from "./texto";
import ContaDialogo from "./Conta";
import Escrever, { type Inicio } from "./Escrever";
import "./mail.css";

const A_CADA = 3 * 60 * 1000;
const ICONE_PASTA: Record<string, string> = { entrada: "📥", enviados: "📤", rascunhos: "📝", lixeira: "🗑", spam: "⚠", arquivo: "🗄" };

export default function Mail() {
  const [contas, { refetch: recarregarContas }] = createResource(() => mailApi.contas().catch(() => [] as Conta[]));
  const [contaId, setContaId] = createSignal<number | null>(null);
  const conta = () => contas()?.find((c) => c.id === contaId()) ?? contas()?.[0] ?? null;
  const [pastas, setPastas] = createSignal<Pasta[]>([]);
  const [pastaId, setPastaId] = createSignal<number | null>(null);
  const pasta = () => pastas().find((p) => p.id === pastaId()) ?? pastas().find((p) => p.papel === "entrada") ?? pastas()[0] ?? null;
  const [busca, setBusca] = createSignal("");
  const [lista, setLista] = createSignal<Resumo[]>([]);
  const [selId, setSelId] = createSignal<number | null>(null);
  const [aberta, setAberta] = createSignal<Aberta | null>(null);
  const [carregando, setCarregando] = createSignal(false);
  const [sincronizando, setSincronizando] = createSignal(false);
  const [editandoConta, setEditandoConta] = createSignal<Conta | "nova" | null>(null);
  const [escrevendo, setEscrevendo] = createSignal<Inicio | null>(null);
  const [aviso, setAviso] = createSignal("");
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 7000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e)); } };

  const recarregarPastas = async () => { const k = conta(); setPastas(k ? await mailApi.pastas(k.id).catch(() => []) : []); };
  const recarregarLista = async () => { const p = pasta(); setLista(p ? await mailApi.lista(p.id, busca()).catch(() => []) : []); };
  const sincronizar = async (calado = false) => {
    const k = conta();
    if (!k || sincronizando()) return;
    setSincronizando(true);
    try {
      await mailApi.sincronizar(k.id, pasta()?.id ?? null);
    } catch (e) {
      if (!calado) avisar(String(e));
    } finally {
      setSincronizando(false);
    }
    await recarregarPastas();
    await recarregarLista();
  };

  // trocou de conta: pastas daqui, depois o que é novo no servidor
  createEffect(on(() => conta()?.id, async (id) => {
    setPastaId(null); setAberta(null); setSelId(null); setLista([]);
    if (id === undefined) { setPastas([]); return; }
    await recarregarPastas();
    await recarregarLista();
    sincronizar(true);
  }));
  // trocou de pasta: lista daqui e busca o que é novo nela
  createEffect(on(() => pasta()?.id, async (id, antes) => {
    if (id === undefined) return;
    await recarregarLista();
    if (antes !== undefined && id !== antes) sincronizar(true);
  }, { defer: true }));
  let esperaBusca: ReturnType<typeof setTimeout> | undefined;
  createEffect(on(busca, () => { clearTimeout(esperaBusca); esperaBusca = setTimeout(recarregarLista, 200); }, { defer: true }));
  const relogio = setInterval(() => sincronizar(true), A_CADA);
  onCleanup(() => clearInterval(relogio));

  // ---------- abrir e agir numa mensagem ----------
  const abrir = (r: Resumo) => tentar(async () => {
    setSelId(r.id);
    setCarregando(true);
    try {
      const a = await mailApi.abrir(r.id);
      if (selId() !== r.id) return;
      setAberta(a);
      if (!r.lida) { setLista((l) => l.map((x) => (x.id === r.id ? { ...x, lida: true } : x))); recarregarPastas(); }
    } finally {
      setCarregando(false);
    }
  });
  const textoDe = (a: Aberta) => a.texto || (a.html ? textoDoHtml(a.html) : "");
  const assinatura = () => (conta()?.assinatura.trim() ? `\n\n-- \n${conta()!.assinatura.trim()}` : "");
  const escreverNova = (para = "") => setEscrevendo({ para, cc: "", assunto: "", texto: assinatura(), responde_a: null });
  const responder = (todos: boolean) => {
    const a = aberta();
    if (!a) return;
    const de = a.responder_para || a.de;
    const quem = todos ? responderTodos(de, a.para, a.cc, conta()?.email ?? "") : { para: de, cc: "" };
    setEscrevendo({ ...quem, assunto: assuntoResposta(a.assunto), texto: assinatura() + citar(textoDe(a), a.de, a.data), responde_a: a.id });
  };
  const encaminhar = () => {
    const a = aberta();
    if (!a) return;
    setEscrevendo({ para: "", cc: "", assunto: assuntoEncaminhar(a.assunto), texto: assinatura() + textoEncaminhado(textoDe(a), a.de, a.para, a.data, a.assunto), responde_a: null });
  };
  const atual = () => lista().find((x) => x.id === selId());
  const alternarEstrela = () => tentar(async () => {
    const r = atual();
    if (!r) return;
    await mailApi.marcar([r.id], "estrela", !r.estrela);
    setLista((l) => l.map((x) => (x.id === r.id ? { ...x, estrela: !r.estrela } : x)));
    setAberta((a) => (a && a.id === r.id ? { ...a, estrela: !r.estrela } : a));
  });
  const naoLida = () => tentar(async () => {
    const r = atual();
    if (!r) return;
    await mailApi.marcar([r.id], "lida", false);
    setLista((l) => l.map((x) => (x.id === r.id ? { ...x, lida: false } : x)));
    setAberta(null); setSelId(null);
    recarregarPastas();
  });
  const tirarDaLista = (id: number) => {
    const i = lista().findIndex((x) => x.id === id);
    const prox = lista()[i + 1] ?? lista()[i - 1];
    setLista((l) => l.filter((x) => x.id !== id));
    setAberta(null); setSelId(null);
    if (prox) abrir(prox);
  };
  const apagar = () => tentar(async () => {
    const r = atual();
    if (!r) return;
    if (pasta()?.papel === "lixeira" || !pastas().some((p) => p.papel === "lixeira")) {
      if (!(await ask("Apagar de vez esta mensagem? Não dá para desfazer.", { title: "Open Mail", kind: "warning", okLabel: "Apagar", cancelLabel: "Cancelar" }))) return;
    }
    await mailApi.mover([r.id], null);
    tirarDaLista(r.id);
    recarregarPastas();
  });
  const mover = (destino: number) => tentar(async () => {
    const r = atual();
    if (!r) return;
    await mailApi.mover([r.id], destino);
    tirarDaLista(r.id);
    recarregarPastas();
    avisar(`Movida para ${pastas().find((p) => p.id === destino)?.titulo ?? "a pasta"}.`);
  });
  const salvarAnexo = (indice: number, nome: string) => tentar(async () => {
    const a = aberta();
    if (!a) return;
    const caminho = await save({ defaultPath: nome });
    if (!caminho) return;
    await mailApi.salvarAnexo(a.id, indice, caminho);
    avisar(`Anexo salvo em ${caminho}`);
  });

  // links dentro da mensagem: abrem no navegador; mailto abre uma mensagem nova
  const prepararQuadro = (f: HTMLIFrameElement) => {
    const doc = f.contentDocument;
    if (!doc) return;
    const ajustar = () => { f.style.height = `${Math.max(120, doc.documentElement.scrollHeight + 8)}px`; };
    ajustar();
    doc.querySelectorAll("img").forEach((i) => i.addEventListener("load", ajustar));
    doc.addEventListener("click", (e) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href") ?? "";
      if (href.toLowerCase().startsWith("mailto:")) escreverNova(decodeURIComponent(href.slice(7).split("?")[0]));
      else if (/^https?:\/\//i.test(href)) tentar(() => mailApi.abrirLink(href));
    });
  };
  const bloqueouImagens = () => !!aberta()?.html && /<img[^>]+src=["']?https?:/i.test(aberta()!.html!);

  // ---------- teclado ----------
  const tecla = (e: KeyboardEvent) => {
    if (escrevendo() || editandoConta()) return;
    const alvo = e.target as HTMLElement;
    const digitando = alvo.closest("input, textarea, select, [contenteditable]");
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ctrl && k === "n") { e.preventDefault(); escreverNova(); }
    else if (ctrl && k === "r" && aberta()) { e.preventDefault(); responder(e.shiftKey); }
    else if (ctrl && k === "f") { e.preventDefault(); (document.querySelector(".busca-mail") as HTMLInputElement | null)?.focus(); }
    else if (e.key === "F5") { e.preventDefault(); sincronizar(); }
    else if (digitando) return;
    else if (e.key === "Delete" && aberta()) { e.preventDefault(); apagar(); }
    else if (e.key === "ArrowDown" || e.key === "ArrowUp" || k === "j" || k === "k") {
      const i = lista().findIndex((x) => x.id === selId());
      const prox = lista()[e.key === "ArrowDown" || k === "j" ? i + 1 : Math.max(0, i - 1)];
      if (prox) { e.preventDefault(); abrir(prox); document.querySelector(`[data-msg="${prox.id}"]`)?.scrollIntoView({ block: "nearest" }); }
    }
  };
  onMount(() => window.addEventListener("keydown", tecla));
  onCleanup(() => window.removeEventListener("keydown", tecla));

  const contaSalva = async (id: number) => {
    setEditandoConta(null);
    await recarregarContas();
    if (contaId() === id) { await recarregarPastas(); sincronizar(); }
    else setContaId(id);
  };
  const contaApagada = async () => { setEditandoConta(null); setContaId(null); await recarregarContas(); };

  return (
    <div class="mail">
      <Show when={contas.state === "ready" && !conta()}>
        <div class="boas-vindas-mail">
          <div class="card">
            <h1>Open Mail</h1>
            <p>Ligue a sua conta de e-mail. As mensagens ficam guardadas aqui no computador e a senha vai para o cofre do sistema.</p>
            <button class="botao primario" onClick={() => setEditandoConta("nova")}>Adicionar conta</button>
          </div>
        </div>
      </Show>
      <Show when={conta()}>
        <aside class="lateral-mail">
          <button class="botao primario escrever" onClick={() => escreverNova()} title="Nova mensagem (Ctrl+N)"><Icone nome="lapis" tamanho={16} /> Escrever</button>
          <Show when={(contas()?.length ?? 0) > 1}>
            <select class="campo" aria-label="Conta" value={conta()!.id} onChange={(e) => setContaId(Number(e.currentTarget.value))}>
              <For each={contas()}>{(k) => <option value={k.id}>{k.email}</option>}</For>
            </select>
          </Show>
          <nav class="pastas" aria-label="Pastas">
            <For each={pastas()}>{(p) => (
              <button class="pasta" classList={{ ativa: p.id === pasta()?.id }} onClick={() => { setPastaId(p.id); setAberta(null); setSelId(null); }}>
                <span class="ic" aria-hidden="true">{ICONE_PASTA[p.papel ?? ""] ?? "📁"}</span>
                <span class="nome">{p.titulo}</span>
                <Show when={p.nao_lidas > 0 && p.papel !== "lixeira" && p.papel !== "spam"}><span class="conta-nl">{p.nao_lidas}</span></Show>
              </button>
            )}</For>
            <Show when={!pastas().length}><p class="dica">{sincronizando() ? "Buscando as pastas…" : "Nenhuma pasta ainda."}</p></Show>
          </nav>
          <footer class="rodape-conta">
            <span class="email" title={conta()!.email}>{conta()!.email}</span>
            <button class="mini" title="Configurar esta conta" aria-label="Configurar conta" onClick={() => setEditandoConta(conta())}>⚙</button>
            <button class="mini" title="Adicionar outra conta" aria-label="Adicionar conta" onClick={() => setEditandoConta("nova")}><Icone nome="mais" tamanho={14} /></button>
          </footer>
        </aside>
        <section class="coluna-lista">
          <header class="topo-lista">
            <input class="campo busca-mail" type="search" placeholder={`Buscar em ${pasta()?.titulo ?? "…"}`} aria-label="Buscar mensagens" value={busca()} onInput={(e) => setBusca(e.currentTarget.value)} />
            <button class="mini" classList={{ girando: sincronizando() }} title="Buscar mensagens novas (F5)" aria-label="Atualizar" onClick={() => sincronizar()}>⟳</button>
          </header>
          <div class="lista-msgs" role="listbox" aria-label="Mensagens">
            <For each={lista()}>{(r) => (
              <button class="item-msg" role="option" aria-selected={r.id === selId()} data-msg={r.id} classList={{ "nao-lida": !r.lida, sel: r.id === selId() }} onClick={() => abrir(r)}>
                <span class="linha1">
                  <span class="quem">{pasta()?.papel === "enviados" ? `Para: ${nomeCurto(r.para)}` : nomeCurto(r.de)}</span>
                  <span class="quando">{dataCurta(r.data)}</span>
                </span>
                <span class="linha2">
                  <span class="assunto">{r.assunto || "(sem assunto)"}</span>
                  <Show when={r.anexo}><span class="sinal" title="Tem anexo">📎</span></Show>
                  <Show when={r.respondida}><span class="sinal" title="Respondida">↩</span></Show>
                  <Show when={r.estrela}><span class="sinal estrela" title="Com estrela">★</span></Show>
                </span>
              </button>
            )}</For>
            <Show when={!lista().length}>
              <p class="vazio-lista">{busca() ? "Nada encontrado." : sincronizando() ? "Buscando mensagens…" : "Nenhuma mensagem aqui."}</p>
            </Show>
          </div>
        </section>
        <main class="leitura-mail">
          <Show when={aberta()} fallback={<div class="vazio-leitura">{carregando() ? "Abrindo…" : "Escolha uma mensagem para ler."}</div>}>
            {(a) => (
              <article class="mensagem" aria-label="Mensagem aberta">
                <div class="acoes-msg" role="toolbar" aria-label="Ações da mensagem">
                  <button class="botao fantasma" onClick={() => responder(false)} title="Responder (Ctrl+R)">↩ Responder</button>
                  <button class="botao fantasma" onClick={() => responder(true)} title="Responder a todos (Ctrl+Shift+R)">⇇ Todos</button>
                  <button class="botao fantasma" onClick={encaminhar}>↪ Encaminhar</button>
                  <span class="espaco" />
                  <button class="mini" classList={{ ligado: a().estrela }} aria-pressed={a().estrela} aria-label="Estrela" title="Estrela" onClick={alternarEstrela}>{a().estrela ? "★" : "☆"}</button>
                  <button class="mini" aria-label="Marcar como não lida" title="Marcar como não lida" onClick={naoLida}>●</button>
                  <select class="campo mover" aria-label="Mover para" value="" onChange={(e) => { const v = Number(e.currentTarget.value); e.currentTarget.value = ""; if (v) mover(v); }}>
                    <option value="" disabled>Mover para…</option>
                    <For each={pastas().filter((p) => p.id !== a().pasta)}>{(p) => <option value={p.id}>{p.titulo}</option>}</For>
                  </select>
                  <button class="mini" aria-label="Apagar" title="Apagar (Delete)" onClick={apagar}><Icone nome="lixeira" tamanho={15} /></button>
                </div>
                <h1 class="assunto-msg">{a().assunto || "(sem assunto)"}</h1>
                <div class="cab-msg">
                  <span class="avatar" aria-hidden="true">{(partes(a().de).nome[0] ?? "?").toUpperCase()}</span>
                  <div class="quem-msg">
                    <div><strong>{partes(a().de).nome}</strong> <span class="email-msg">&lt;{partes(a().de).email}&gt;</span></div>
                    <div class="para-msg">Para: {a().para || "—"}<Show when={a().cc}> · Cc: {a().cc}</Show></div>
                  </div>
                  <time class="data-msg">{dataLonga(a().data)}</time>
                </div>
                <Show when={a().anexos.length}>
                  <div class="anexos-msg" aria-label="Anexos">
                    <For each={a().anexos}>{(x) => (
                      <button class="anexo" title="Salvar o anexo" onClick={() => salvarAnexo(x.indice, x.nome)}>📎 {x.nome} <span class="tam">{tamanho(x.tamanho)}</span></button>
                    )}</For>
                  </div>
                </Show>
                <Show when={bloqueouImagens()}><p class="aviso-imagens">Imagens de fora da mensagem não foram carregadas, para ninguém saber que você abriu.</p></Show>
                <Show when={a().html} fallback={<div class="texto-msg">{a().texto}</div>}>
                  <iframe class="corpo-html" title="Corpo da mensagem" sandbox="allow-same-origin" srcdoc={paginaSegura(a().html!)} onLoad={(e) => prepararQuadro(e.currentTarget)} />
                </Show>
              </article>
            )}
          </Show>
        </main>
      </Show>
      <Show when={editandoConta()}>
        {(k) => <ContaDialogo conta={k() === "nova" ? null : (k() as Conta)} fechar={() => setEditandoConta(null)} salvo={contaSalva} apagada={contaApagada} />}
      </Show>
      <Show when={escrevendo() && conta()}>
        <Escrever conta={conta()!} inicio={escrevendo()!} fechar={() => setEscrevendo(null)} enviado={(t) => { setEscrevendo(null); avisar(t); if (pasta()?.papel === "enviados") sincronizar(true); }} />
      </Show>
      <Show when={aviso()}><div class="aviso-mail" role="status">{aviso()}</div></Show>
    </div>
  );
}