import { For, Show, createEffect, createSignal, on, onCleanup, onMount } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { dentroDoApp } from "../api";
import { teamsApi, type Eu, type Msg, type Sala } from "./api";
import { agrupar, corDe, enderecos, hora, iniciais, juntar, tamanho } from "./texto";
import { Ligacao, conviteValido, temVideo, type Fase, type Sinal } from "./chamada";
import TelaChamada from "./TelaChamada";
import { Conferencia, TIPO, ativos, registrar, type Par, type Presenca } from "./grupo";
import TelaGrupo from "./TelaGrupo";
import "./teams.css";

type Dialogo =
  | { tipo: "conversa" }
  | { tipo: "canal" }
  | { tipo: "entrar" }
  | { tipo: "convidar" }
  | { tipo: "recuperar" };

function Avatar(p: { id: string; nome: string; pequeno?: boolean }) {
  return <span class={"avatar-teams" + (p.pequeno ? " pequeno" : "")} style={{ background: corDe(p.id) }} aria-hidden="true">{iniciais(p.nome)}</span>;
}

function Imagem(p: { msg: Msg; salvar: () => void }) {
  const [src, setSrc] = createSignal("");
  onMount(() => { teamsApi.imagem(p.msg.arquivo!.fonte, p.msg.arquivo!.tipo).then(setSrc, () => setSrc("")); });
  return (
    <button class="imagem-msg" onClick={p.salvar} title={`Salvar ${p.msg.arquivo!.nome}`}>
      <Show when={src()} fallback={<span class="carregando-img">🖼 {p.msg.arquivo!.nome}</span>}>
        <img src={src()} alt={p.msg.arquivo!.nome} />
      </Show>
    </button>
  );
}

export default function Teams() {
  const [eu, setEu] = createSignal<Eu | null>(null);
  const [pronto, setPronto] = createSignal(false);
  const [salas, setSalas] = createSignal<Sala[]>([]);
  const [salaId, setSalaId] = createSignal<string | null>(null);
  const sala = () => salas().find((s) => s.id === salaId()) ?? null;
  const [msgs, setMsgs] = createSignal<Msg[]>([]);
  const [antes, setAntes] = createSignal<string | null>(null);
  const [carregando, setCarregando] = createSignal(false);
  const [texto, setTexto] = createSignal("");
  const [enviando, setEnviando] = createSignal(false);
  const [dialogo, setDialogo] = createSignal<Dialogo | null>(null);
  const [filtro, setFiltro] = createSignal("");
  const [aviso, setAviso] = createSignal("");
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 7000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e)); } };
  let rolagem: HTMLDivElement | undefined;
  let caixa: HTMLTextAreaElement | undefined;
  let ultimaLida = "";
  const [lig, setLig] = createSignal<Ligacao | null>(null);
  const [fase, setFase] = createSignal<Fase>("fim");
  const [midia, setMidia] = createSignal<{ local: MediaStream | null; remoto: MediaStream | null }>({ local: null, remoto: null });
  const nomeDe = (salaId: string) => salas().find((s) => s.id === salaId)?.nome ?? "Chamada";
  const novaLigacao = (salaId: string, video: boolean, entrada: boolean, outro: string, convite?: Sinal) => {
    const l = new Ligacao(salaId, video, entrada, outro, {
      fase: (f, motivo) => {
        setFase(f);
        if (f === "fim") { if (motivo) avisar(motivo); setTimeout(() => { if (lig() === l) setLig(null); }, 300); }
      },
      midia: (local, remoto) => setMidia({ local, remoto: new MediaStream(remoto.getTracks()) }),
    }, convite);
    setMidia({ local: null, remoto: null });
    setFase(l.fase);
    setLig(l);
    return l;
  };
  const ligar = (video: boolean) => {
    const s = sala();
    if (!s || lig()) return;
    void novaLigacao(s.id, video, false, s.id).ligar();
  };
  const [conf, setConf] = createSignal<Conferencia | null>(null);
  const [pares, setPares] = createSignal<Par[]>([]);
  const [minhaCamera, setMinhaCamera] = createSignal<MediaStream | null>(null);
  const [presencas, setPresencas] = createSignal<Record<string, Presenca[]>>({});
  const [agora, setAgora] = createSignal(Date.now());
  const relogio = setInterval(() => setAgora(Date.now()), 15000);
  onCleanup(() => clearInterval(relogio));
  const naSala = (id: string) => ativos(presencas()[id] ?? [], agora()).filter((p) => p.usuario !== eu()?.usuario);
  const entrarNoGrupo = async (video: boolean) => {
    const s = sala();
    if (!s || conf() || lig()) return;
    const ja = naSala(s.id);
    const c = new Conferencia(s.id, ja[0]?.confId ?? Math.random().toString(36).slice(2) + Date.now().toString(36), video, eu()!.usuario, {
      mudou: () => { setPares(c.lista()); setMinhaCamera(c.ativo ? c.local : null); if (!c.ativo && conf() === c) { setConf(null); setPares([]); } },
      aviso: avisar,
    });
    setConf(c);
    try { await c.entrar(presencas()[s.id] ?? []); } catch (e) { avisar(String(e)); setConf(null); }
  };
  const sinalChegou = (s: Sinal) => {
    if (s.tipo === TIPO) {
      setPresencas((p) => ({ ...p, [s.sala]: registrar(p[s.sala] ?? [], s) }));
      if (conf()?.sala === s.sala) void conf()!.sinal(s);
      return;
    }
    if (s.conteudo?.conf_id) { if (conf()) void conf()!.sinal(s); return; }
    if (s.conteudo?.invitee && s.conteudo.invitee !== eu()?.usuario) return;
    const atual = lig();
    if (atual && s.conteudo?.call_id === atual.callId) return void atual.sinal(s, eu()?.usuario ?? "");
    if (!conviteValido(s, eu()?.usuario ?? "")) return;
    if (atual) { void teamsApi.sinalizar(s.sala, "m.call.hangup", { call_id: s.conteudo.call_id, party_id: "ocupado", version: "1", reason: "user_busy" }); return; }
    novaLigacao(s.sala, temVideo(s.conteudo.offer.sdp), true, s.remetente, s);
  };

  const noFim = () => !rolagem || rolagem.scrollHeight - rolagem.scrollTop - rolagem.clientHeight < 80;
  const descer = () => requestAnimationFrame(() => { if (rolagem) rolagem.scrollTop = rolagem.scrollHeight; });

  const recarregarSalas = async () => setSalas(await teamsApi.salas().catch(() => [] as Sala[]));
  const carregarNovas = async (rolar = false) => {
    const id = salaId();
    if (!id || sala()?.convite) return;
    const estava = noFim();
    const p = await teamsApi.mensagens(id).catch((e) => { avisar(String(e)); return null; });
    if (!p || salaId() !== id) return;
    setMsgs((a) => juntar(a, p.msgs));
    if (antes() === null && p.antes) setAntes(p.antes);
    if (rolar || estava) descer();
    marcarLida();
  };
  const carregarAntigas = async () => {
    const id = salaId();
    if (!id || !antes() || carregando()) return;
    setCarregando(true);
    const altura = rolagem?.scrollHeight ?? 0;
    try {
      const p = await teamsApi.mensagens(id, antes());
      if (salaId() !== id) return;
      setMsgs((a) => juntar(a, p.msgs));
      setAntes(p.msgs.length ? p.antes : null);
      requestAnimationFrame(() => { if (rolagem) rolagem.scrollTop += rolagem.scrollHeight - altura; });
    } catch (e) { avisar(String(e)); } finally { setCarregando(false); }
  };
  const marcarLida = () => {
    const id = salaId();
    const ult = [...msgs()].reverse().find((m) => m.tipo !== "evento");
    if (!id || !ult || ult.id === ultimaLida || document.hidden) return;
    ultimaLida = ult.id;
    teamsApi.lida(id, ult.id).then(recarregarSalas, () => {});
  };

  createEffect(on(salaId, () => {
    setMsgs([]); setAntes(null); ultimaLida = "";
    void carregarNovas(true);
    caixa?.focus();
  }, { defer: true }));

  onMount(async () => {
    try { setEu(await teamsApi.estado()); } catch (e) { avisar(String(e)); }
    setPronto(true);
    if (eu()) await recarregarSalas();
    if (!dentroDoApp) return;
    const tira1 = await listen<string[]>("teams-mudou", (e) => {
      void recarregarSalas();
      if (salaId() && e.payload.includes(salaId()!)) void carregarNovas();
    });
    const tira2 = await listen<string>("teams-erro", (e) => avisar(e.payload));
    const tira3 = await listen<Sinal>("teams-chamada", (e) => sinalChegou(e.payload));
    const visivel = () => marcarLida();
    document.addEventListener("visibilitychange", visivel);
    onCleanup(() => { tira1(); tira2(); tira3(); lig()?.encerrar(); void conf()?.sair(); document.removeEventListener("visibilitychange", visivel); });
  });

  const enviar = async () => {
    const t = texto().trim();
    const id = salaId();
    if (!t || !id || enviando()) return;
    setEnviando(true);
    try {
      await teamsApi.enviar(id, t);
      setTexto("");
      await carregarNovas(true);
    } catch (e) { avisar(String(e)); } finally { setEnviando(false); caixa?.focus(); }
  };
  const anexar = async () => {
    const id = salaId();
    if (!id) return;
    const r = await open({ multiple: true });
    const lista = Array.isArray(r) ? r : r ? [r] : [];
    for (const c of lista) await tentar(() => teamsApi.enviarArquivo(id, c));
    if (lista.length) await carregarNovas(true);
  };
  const salvar = async (m: Msg) => {
    const a = m.arquivo;
    if (!a) return;
    const c = await save({ defaultPath: a.nome });
    if (c) await tentar(async () => { await teamsApi.salvarArquivo(a.fonte, c); avisar(`Salvo: ${a.nome}`); });
  };
  const aceitar = (s: Sala) => tentar(async () => { await teamsApi.entrarEm(s.id); await recarregarSalas(); setSalaId(null); setSalaId(s.id); });
  const recusar = (s: Sala) => tentar(async () => { await teamsApi.sairDaSala(s.id); if (salaId() === s.id) setSalaId(null); await recarregarSalas(); });
  const sairDaSala = async () => {
    const s = sala();
    if (!s) return;
    if (!(await ask(`Sair de "${s.nome}"? Para voltar, alguém vai ter que convidar você de novo.`, { title: "Open Teams", kind: "warning" }))) return;
    await recusar(s);
  };
  const sairDaConta = async () => {
    if (!(await ask("Sair da conta neste computador? As mensagens cifradas antigas só voltam com a chave de recuperação.", { title: "Open Teams", kind: "warning" }))) return;
    await tentar(async () => { await teamsApi.sair(); setEu(null); setSalas([]); setSalaId(null); });
  };

  const visiveis = () => {
    const f = filtro().trim().toLowerCase();
    return salas().filter((s) => !f || s.nome.toLowerCase().includes(f));
  };
  const grupo = (tipo: "convite" | "direta" | "canal") =>
    visiveis().filter((s) => (tipo === "convite" ? s.convite : !s.convite && (tipo === "direta" ? s.direta : !s.direta)));

  const tecla = (e: KeyboardEvent) => {
    if (e.ctrlKey && e.key.toLowerCase() === "k") { e.preventDefault(); document.querySelector<HTMLInputElement>(".filtro-salas")?.focus(); }
    if (e.ctrlKey && e.key.toLowerCase() === "n" && eu()) { e.preventDefault(); setDialogo({ tipo: "conversa" }); }
    if (e.key === "Escape" && dialogo()) setDialogo(null);
  };
  onMount(() => window.addEventListener("keydown", tecla));
  onCleanup(() => window.removeEventListener("keydown", tecla));

  const ItemSala = (p: { s: Sala }) => (
    <button class={"item-sala" + (p.s.id === salaId() ? " ativa" : "") + (p.s.nao_lidas ? " com-novas" : "")} onClick={() => setSalaId(p.s.id)}>
      <Show when={p.s.direta} fallback={<span class="marca-canal" aria-hidden="true">#</span>}><Avatar id={p.s.id} nome={p.s.nome} pequeno /></Show>
      <span class="nome">{p.s.nome}</span>
      <Show when={p.s.nao_lidas > 0}><span class="conta-nl" aria-label={`${p.s.nao_lidas} novas`}>{p.s.nao_lidas}</span></Show>
    </button>
  );

  return (
    <div class="teams">
      <Show when={pronto()}>
        <Show when={eu()} fallback={<Entrar entrou={async (e) => { setEu(e); await recarregarSalas(); }} />}>
          <aside class="lateral-teams">
            <div class="topo-lateral">
              <input class="campo filtro-salas" placeholder="Procurar conversa (Ctrl+K)" value={filtro()} onInput={(e) => setFiltro(e.currentTarget.value)} aria-label="Procurar conversa" />
            </div>
            <div class="novas">
              <button class="botao primario" onClick={() => setDialogo({ tipo: "conversa" })} title="Conversa com uma pessoa (Ctrl+N)">+ Conversa</button>
              <button class="botao fantasma" onClick={() => setDialogo({ tipo: "canal" })}>+ Canal</button>
            </div>
            <nav class="salas">
              <Show when={grupo("convite").length}>
                <h2>Convites</h2>
                <For each={grupo("convite")}>{(s) => <ItemSala s={s} />}</For>
              </Show>
              <h2>Conversas</h2>
              <For each={grupo("direta")} fallback={<p class="dica">Ninguém ainda. Comece com “+ Conversa”.</p>}>{(s) => <ItemSala s={s} />}</For>
              <h2>Canais</h2>
              <For each={grupo("canal")} fallback={<p class="dica">Nenhum canal. Crie um ou entre num que já existe.</p>}>{(s) => <ItemSala s={s} />}</For>
              <button class="link-entrar" onClick={() => setDialogo({ tipo: "entrar" })}>Entrar num canal pelo endereço…</button>
            </nav>
            <div class="rodape-teams">
              <Avatar id={eu()!.usuario} nome={eu()!.usuario} pequeno />
              <span class="quem-eu" title={eu()!.usuario}>{eu()!.usuario}</span>
              <button class="mini" title="Chave de recuperação" aria-label="Chave de recuperação" onClick={() => setDialogo({ tipo: "recuperar" })}>🔑</button>
              <button class="mini" title="Sair da conta" aria-label="Sair da conta" onClick={sairDaConta}>⎋</button>
            </div>
          </aside>

          <main class="conversa">
            <Show when={sala()} fallback={<div class="vazio-conversa"><p>Escolha uma conversa à esquerda ou comece uma nova.</p></div>}>
              {(s) => (
                <>
                  <header class="cab-conversa">
                    <div class="titulo">
                      <h1>{s().nome}</h1>
                      <span class="sub">
                        <Show when={s().criptografada}><span class="cadeado" title="Só quem está na conversa consegue ler">🔒 Cifrada</span></Show>
                        <span>{s().membros} {s().membros === 1 ? "pessoa" : "pessoas"}</span>
                        <Show when={s().topico}><span class="topico">{s().topico}</span></Show>
                      </span>
                    </div>
                    <Show when={!s().convite && s().direta && s().membros <= 2}>
                      <button class="mini ligar" aria-label="Chamada de voz" title="Chamada de voz" disabled={!!lig()} onClick={() => ligar(false)}>📞</button>
                      <button class="mini ligar" aria-label="Chamada de vídeo" title="Chamada de vídeo" disabled={!!lig()} onClick={() => ligar(true)}>🎥</button>
                    </Show>
                    <Show when={!s().convite && !(s().direta && s().membros <= 2)}>
                      <button class="mini ligar" aria-label="Chamada em grupo de voz" title="Chamada em grupo de voz" disabled={!!lig() || !!conf()} onClick={() => entrarNoGrupo(false)}>📞</button>
                      <button class="mini ligar" aria-label="Chamada em grupo de vídeo" title="Chamada em grupo de vídeo" disabled={!!lig() || !!conf()} onClick={() => entrarNoGrupo(true)}>🎥</button>
                    </Show>
                    <Show when={!s().convite}>
                      <button class="botao fantasma" onClick={() => setDialogo({ tipo: "convidar" })}>Convidar</button>
                      <button class="botao fantasma" onClick={sairDaSala}>Sair</button>
                    </Show>
                  </header>

                  <Show when={!s().convite} fallback={
                    <div class="convite-card card">
                      <p><strong>{s().convidou ?? "Alguém"}</strong> convidou você para <strong>{s().nome}</strong>.</p>
                      <div class="acoes"><button class="botao primario" onClick={() => aceitar(s())}>Aceitar</button><button class="botao fantasma" onClick={() => recusar(s())}>Recusar</button></div>
                    </div>
                  }>
                    <Show when={!conf() && naSala(s().id).length}>
                      <div class="faixa-grupo" role="status">
                        <span>🔴 Chamada em grupo com {naSala(s().id).length} {naSala(s().id).length === 1 ? "pessoa" : "pessoas"}</span>
                        <button class="botao primario" onClick={() => entrarNoGrupo(naSala(s().id).some((p) => p.video))}>Entrar</button>
                        <button class="botao fantasma" onClick={() => entrarNoGrupo(false)}>Entrar só com voz</button>
                      </div>
                    </Show>
                    <div class="linha-tempo" ref={rolagem} onScroll={(e) => { if (e.currentTarget.scrollTop < 60) void carregarAntigas(); }}>
                      <Show when={antes()}><button class="mais-antigas" onClick={carregarAntigas} disabled={carregando()}>{carregando() ? "Carregando…" : "Ver mensagens mais antigas"}</button></Show>
                      <Show when={!msgs().length && !antes()}><p class="inicio-conversa">Este é o começo da conversa.</p></Show>
                      <For each={agrupar(msgs())}>{(l) => (
                        <>
                          <Show when={l.novoDia}><div class="separador-dia"><span>{l.novoDia}</span></div></Show>
                          <Show when={l.msg.tipo !== "evento"} fallback={<div class="evento">{l.msg.texto} · {hora(l.msg.ts)}</div>}>
                            <div class={"msg" + (l.continua ? " continua" : "") + (l.msg.minha ? " minha" : "")} data-id={l.msg.id}>
                              <Show when={!l.continua} fallback={<span class="hora-lado">{hora(l.msg.ts)}</span>}><Avatar id={l.msg.autor} nome={l.msg.nome_autor} /></Show>
                              <div class="corpo">
                                <Show when={!l.continua}><div class="cab"><span class="autor" style={{ color: corDe(l.msg.autor) }}>{l.msg.nome_autor}</span><span class="hora">{hora(l.msg.ts)}</span></div></Show>
                                <Show when={l.msg.tipo === "texto" || l.msg.tipo === "aviso"}><div class={"texto" + (l.msg.tipo === "aviso" ? " aviso" : "")}>{l.msg.texto}</div></Show>
                                <Show when={l.msg.tipo === "fechada"}><div class="texto fechada">🔒 Mensagem cifrada que este aparelho ainda não consegue abrir. Use a chave de recuperação (🔑) para liberar as antigas.</div></Show>
                                <Show when={l.msg.tipo === "imagem" && l.msg.arquivo}><Imagem msg={l.msg} salvar={() => salvar(l.msg)} /></Show>
                                <Show when={l.msg.tipo === "arquivo" && l.msg.arquivo}>
                                  <button class="arquivo-msg" onClick={() => salvar(l.msg)} title="Salvar no computador">📄 <span class="nome">{l.msg.arquivo!.nome}</span><span class="tam">{tamanho(l.msg.arquivo!.tamanho)}</span></button>
                                </Show>
                              </div>
                            </div>
                          </Show>
                        </>
                      )}</For>
                    </div>

                    <form class="compositor" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
                      <button type="button" class="mini clipe" title="Mandar arquivo" aria-label="Mandar arquivo" onClick={anexar}>📎</button>
                      <textarea ref={caixa} class="campo caixa-msg" rows={1} placeholder={`Mensagem para ${s().nome}`} value={texto()} aria-label="Mensagem"
                        onInput={(e) => { setTexto(e.currentTarget.value); e.currentTarget.style.height = "auto"; e.currentTarget.style.height = Math.min(e.currentTarget.scrollHeight, 180) + "px"; }}
                        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); void enviar(); } }} />
                      <button class="botao primario enviar" disabled={!texto().trim() || enviando()}>Enviar</button>
                    </form>
                  </Show>
                </>
              )}
            </Show>
          </main>
        </Show>
      </Show>

      <Show when={dialogo()}>
        {(d) => <DialogoTeams d={d()} sala={sala()} fechar={() => setDialogo(null)} avisar={avisar}
          abrir={async (id) => { await recarregarSalas(); setSalaId(id); }} />}
      </Show>
      <Show when={conf()}>
        {(c) => <TelaGrupo conf={c()} pares={pares()} local={minhaCamera()} nomeSala={nomeDe(c().sala)} nomeDe={(u) => u.replace(/^@/, "").split(":")[0]} eu={eu()!.usuario} />}
      </Show>
      <Show when={lig()}>
        {(l) => <TelaChamada lig={l()} nome={nomeDe(l().sala)} fase={fase()} local={midia().local} remoto={midia().remoto} />}
      </Show>
      <Show when={aviso()}><div class="aviso-teams" role="status">{aviso()}</div></Show>
    </div>
  );
}

function Entrar(p: { entrou: (e: Eu) => void }) {
  const [servidor, setServidor] = createSignal("matrix.org");
  const [usuario, setUsuario] = createSignal("");
  const [senha, setSenha] = createSignal("");
  const [erro, setErro] = createSignal("");
  const [indo, setIndo] = createSignal(false);
  const entrar = async (e: Event) => {
    e.preventDefault();
    if (!usuario().trim() || !senha()) return setErro("Preencha usuário e senha.");
    setIndo(true); setErro("");
    try { p.entrou(await teamsApi.entrar(servidor(), usuario(), senha())); } catch (x) { setErro(String(x)); } finally { setIndo(false); }
  };
  return (
    <div class="entrar-teams">
      <form class="card" onSubmit={entrar}>
        <h1>Open Teams</h1>
        <p>Conversas e canais cifrados de ponta a ponta, pela rede aberta Matrix. Funciona com qualquer conta Matrix.</p>
        <label class="campo-rotulo">Servidor<input class="campo" value={servidor()} onInput={(e) => setServidor(e.currentTarget.value)} /></label>
        <label class="campo-rotulo">Usuário<input class="campo" placeholder="ana ou @ana:matrix.org" value={usuario()} onInput={(e) => setUsuario(e.currentTarget.value)} autocomplete="username" /></label>
        <label class="campo-rotulo">Senha<input class="campo" type="password" value={senha()} onInput={(e) => setSenha(e.currentTarget.value)} autocomplete="current-password" /></label>
        <Show when={erro()}><p class="erro" role="alert">{erro()}</p></Show>
        <button class="botao primario" disabled={indo()}>{indo() ? "Entrando…" : "Entrar"}</button>
        <p class="dica">Não tem conta? <a href="#" onClick={(e) => { e.preventDefault(); void teamsApi.abrirLink("https://app.element.io/#/register"); }}>Criar uma de graça</a> e volte aqui.</p>
      </form>
    </div>
  );
}

function DialogoTeams(p: { d: Dialogo; sala: Sala | null; fechar: () => void; avisar: (t: string) => void; abrir: (id: string) => Promise<void> }) {
  const [a, setA] = createSignal("");
  const [b, setB] = createSignal("");
  const [c, setC] = createSignal("");
  const [erro, setErro] = createSignal("");
  const [indo, setIndo] = createSignal(false);
  const t = p.d.tipo;
  const titulo = { conversa: "Nova conversa", canal: "Novo canal", entrar: "Entrar num canal", convidar: "Convidar para a conversa", recuperar: "Chave de recuperação" }[t];
  const confirmar = async (e: Event) => {
    e.preventDefault();
    setIndo(true); setErro("");
    try {
      if (t === "conversa") await p.abrir(await teamsApi.conversa(a()));
      if (t === "canal") { if (!a().trim()) throw "Dê um nome ao canal."; await p.abrir(await teamsApi.criarSala(a(), b(), enderecos(c()))); }
      if (t === "entrar") await p.abrir(await teamsApi.entrarEm(a()));
      if (t === "convidar") { for (const u of enderecos(a())) await teamsApi.convidar(p.sala!.id, u); p.avisar("Convite enviado."); }
      if (t === "recuperar") { await teamsApi.recuperar(a()); p.avisar("Chave aceita. As mensagens antigas vão aparecendo."); }
      p.fechar();
    } catch (x) { setErro(String(x)); } finally { setIndo(false); }
  };
  return (
    <div class="fundo-dialogo" onClick={(e) => { if (e.target === e.currentTarget) p.fechar(); }}>
      <form class="card dialogo-teams" onSubmit={confirmar} role="dialog" aria-label={titulo}>
        <h2>{titulo}</h2>
        <Show when={t === "conversa"}><label class="campo-rotulo">Endereço da pessoa<input class="campo" autofocus placeholder="@bia:matrix.org" value={a()} onInput={(e) => setA(e.currentTarget.value)} /></label></Show>
        <Show when={t === "canal"}>
          <label class="campo-rotulo">Nome<input class="campo" autofocus placeholder="Projeto Aurora" value={a()} onInput={(e) => setA(e.currentTarget.value)} /></label>
          <label class="campo-rotulo">Assunto (opcional)<input class="campo" value={b()} onInput={(e) => setB(e.currentTarget.value)} /></label>
          <label class="campo-rotulo">Convidar (opcional)<input class="campo" placeholder="@bia:matrix.org, @caio:matrix.org" value={c()} onInput={(e) => setC(e.currentTarget.value)} /></label>
          <p class="dica">O canal nasce cifrado: só quem estiver nele lê as mensagens.</p>
        </Show>
        <Show when={t === "entrar"}><label class="campo-rotulo">Endereço do canal<input class="campo" autofocus placeholder="#nome:matrix.org" value={a()} onInput={(e) => setA(e.currentTarget.value)} /></label></Show>
        <Show when={t === "convidar"}><label class="campo-rotulo">Endereços<input class="campo" autofocus placeholder="@bia:matrix.org" value={a()} onInput={(e) => setA(e.currentTarget.value)} /></label></Show>
        <Show when={t === "recuperar"}>
          <p class="dica">Num aparelho novo, as mensagens cifradas antigas ficam trancadas. A chave de recuperação (criada no app em que você ligou o backup das chaves) libera.</p>
          <label class="campo-rotulo">Chave<input class="campo" autofocus placeholder="EsTc 1234 …" value={a()} onInput={(e) => setA(e.currentTarget.value)} /></label>
        </Show>
        <Show when={erro()}><p class="erro" role="alert">{erro()}</p></Show>
        <div class="acoes">
          <button type="button" class="botao fantasma" onClick={p.fechar}>Cancelar</button>
          <button class="botao primario" disabled={indo()}>{indo() ? "Aguarde…" : t === "canal" ? "Criar" : t === "convidar" ? "Convidar" : t === "recuperar" ? "Liberar" : "Abrir"}</button>
        </div>
      </form>
    </div>
  );
}