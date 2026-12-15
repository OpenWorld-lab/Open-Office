import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { api, dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { tarefasApi } from "../tasks/api";
import { CORES, calApi, type Agenda, type Alcance, type Evento, type Ocorrencia, type TarefaNoDia } from "./api";
import { DIA, andar, gradeDoMes, hora, inicioDaSemana, inicioDoDia, intervalo, mesmoDia, somarDias, tituloDoPeriodo, type Visao } from "./datas";
import EventoDialogo, { PerguntaAlcance, eventoNovo } from "./Evento";
import Grade from "./Grade";
import "./calendar.css";

type Aberto = { evento: Evento; ocorrencia: number | null; leitura: boolean };
type Pergunta = { acao: "mudar" | "apagar"; fazer: (a: Alcance) => void };

export default function Calendar(props: { tipo: string | null; item: number | null }) {
  const [visao, setVisao] = createSignal<Visao>("semana");
  const [foco, setFoco] = createSignal(Date.now());
  const [agendas, { refetch: recarregarAgendas }] = createResource(() => calApi.agendas().catch(() => []));
  const faixa = createMemo(() => intervalo(visao(), foco()));
  const [periodo, { refetch: recarregarPeriodo }] = createResource(faixa, ([de, ate]) => calApi.periodo(de, ate).catch(() => null));
  const [proximos, { refetch: recarregarProximos }] = createResource(() => {
    const h = inicioDoDia(Date.now());
    return calApi.periodo(h, somarDias(h, 7)).catch(() => null);
  });
  const [aberto, setAberto] = createSignal<Aberto | null>(null);
  const [pergunta, setPergunta] = createSignal<Pergunta | null>(null);
  const [assinando, setAssinando] = createSignal(false);
  const [criandoAgenda, setCriandoAgenda] = createSignal(false);
  const [aviso, setAviso] = createSignal("");
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;

  const avisar = (t: string) => { clearTimeout(esperaAviso); setAviso(t); esperaAviso = setTimeout(() => setAviso(""), 6000); };
  const tentar = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { avisar(String(e)); } };
  const recarregar = () => { recarregarAgendas(); recarregarPeriodo(); recarregarProximos(); };
  const agendaPadrao = () => agendas()?.find((a) => !a.url && a.visivel)?.id ?? agendas()?.find((a) => !a.url)?.id ?? 0;
  const eventos = () => periodo()?.eventos ?? [];
  const tarefas = () => periodo()?.tarefas ?? [];

  // ---------- abrir, criar, salvar, mover, apagar ----------
  const abrirOcorrencia = (o: Ocorrencia) => tentar(async () => {
    const e = await calApi.ler(o.evento_id);
    if (!e) return;
    setAberto({ evento: { ...e, inicio: o.inicio, fim: o.fim }, ocorrencia: e.regra ? o.ocorrencia : null, leitura: o.somente_leitura });
  });
  const criar = (ini?: number, fim?: number, diaInteiro = false) => tentar(async () => {
    let ag = agendaPadrao();
    if (!ag) { ag = await calApi.criarAgenda("Pessoal", CORES[0]); recarregarAgendas(); }
    setAberto({ evento: eventoNovo(ag, ini, fim, diaInteiro), ocorrencia: null, leitura: false });
  });
  /** Pergunta "Só este / seguintes / todos" quando o evento repete. */
  const comAlcance = (repete: boolean, acao: Pergunta["acao"], fazer: (a: Alcance) => void) =>
    repete ? setPergunta({ acao, fazer }) : fazer("todos");
  const salvar = (e: Evento, ocorrencia: number | null) =>
    comAlcance(ocorrencia !== null, "mudar", (a) => tentar(async () => { await calApi.salvar(e, a, ocorrencia); recarregar(); }));
  const apagar = (e: Evento, ocorrencia: number | null) =>
    comAlcance(ocorrencia !== null, "apagar", (a) => tentar(async () => { await calApi.apagar(e.id, a, ocorrencia); recarregar(); avisar("Evento apagado."); }));
  const mover = (o: Ocorrencia, ini: number, fim: number) => tentar(async () => {
    const e = await calApi.ler(o.evento_id);
    if (!e) return;
    const novo = { ...e, inicio: ini, fim };
    if (e.regra) comAlcance(true, "mudar", (a) => tentar(async () => { await calApi.salvar(novo, a, o.ocorrencia); recarregar(); }));
    else { await calApi.salvar(novo, "todos", null); recarregar(); }
  });

  // ---------- tarefas ----------
  const concluirTarefa = (t: TarefaNoDia) => tentar(async () => {
    const r = await tarefasApi.concluir(t.id, true);
    recarregar();
    avisar(r.repetiu ? "Tarefa feita. Ela repete: foi para a próxima data." : `"${t.titulo}" concluída.`);
  });
  const Tarefa = (p: { t: TarefaNoDia }) => (
    <span class="tarefa-chip" title={`${p.t.titulo} · ${p.t.lista}`}>
      <button class="bolinha" aria-label={`Concluir ${p.t.titulo}`} onClick={(e) => { e.stopPropagation(); concluirTarefa(p.t); }} />
      <button class="nome" onClick={(e) => { e.stopPropagation(); api.abrirApp("open-tasks", p.t.id, "tarefa").catch(() => {}); }}>
        {p.t.com_hora ? `${hora(p.t.prazo)} ` : ""}{p.t.titulo}
      </button>
    </span>
  );

  // ---------- agendas ----------
  const mudarAgenda = (a: Agenda) => tentar(async () => { await calApi.atualizarAgenda(a); recarregar(); });
  const novaCor = () => CORES[(agendas()?.length ?? 0) % CORES.length];
  const criarAgenda = (nome: string) => tentar(async () => { setCriandoAgenda(false); if (nome.trim()) { await calApi.criarAgenda(nome, novaCor()); recarregarAgendas(); } });
  const apagarAgenda = (a: Agenda) => tentar(async () => {
    const ok = await ask(a.url ? `Parar de assinar "${a.nome}"? Os eventos dela saem do calendário.` : `A agenda "${a.nome}" e todos os eventos dela vão ser apagados. Não dá para desfazer.`,
      { title: a.url ? "Parar de assinar?" : "Apagar agenda?", kind: "warning", okLabel: a.url ? "Parar de assinar" : "Apagar agenda", cancelLabel: "Cancelar" });
    if (!ok) return;
    await calApi.apagarAgenda(a.id);
    recarregar();
  });
  const exportar = (a: Agenda) => tentar(async () => {
    const arquivo = await save({ defaultPath: `${a.nome.replace(/[<>:"/\\|?*]/g, "-")}.ics`, filters: [{ name: "Calendário", extensions: ["ics"] }] });
    if (!arquivo) return;
    await calApi.exportar(a.id, arquivo);
    avisar("Agenda exportada.");
  });
  const importar = () => tentar(async () => {
    const arquivo = await open({ filters: [{ name: "Calendário", extensions: ["ics"] }] });
    if (typeof arquivo !== "string") return;
    const n = await calApi.importar(arquivo, novaCor());
    recarregar();
    avisar(n === 1 ? "1 evento importado." : `${n} eventos importados.`);
  });
  const mostrarTarefas = (v: boolean) => tentar(async () => { await calApi.mostrarTarefas(v); recarregar(); });

  // ---------- atalhos e eventos ----------
  const digitando = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || !!aberto() || !!pergunta();
  const atalho = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") { e.preventDefault(); criar(); return; }
    if (digitando(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "m") setVisao("mes");
    else if (k === "s") setVisao("semana");
    else if (k === "d") setVisao("dia");
    else if (k === "t") setFoco(Date.now());
    else if (e.key === "ArrowLeft") setFoco(andar(visao(), foco(), -1));
    else if (e.key === "ArrowRight") setFoco(andar(visao(), foco(), 1));
  };
  const abrirItem = (tipo: string | null, id: number) => tentar(async () => {
    if (tipo !== "evento") return;
    const e = await calApi.ler(id);
    if (!e) return;
    setFoco(e.inicio);
    const ag = agendas()?.find((a) => a.id === e.agenda_id);
    setAberto({ evento: e, ocorrencia: e.regra ? e.inicio : null, leitura: !!ag?.url });
  });
  onMount(async () => {
    window.addEventListener("keydown", atalho);
    calApi.atualizarAssinaturas(null, false).catch(() => {});
    const seisHoras = setInterval(() => calApi.atualizarAssinaturas(null, false).catch(() => {}), 6 * 60 * 60 * 1000);
    onCleanup(() => clearInterval(seisHoras));
    if (props.item) abrirItem(props.tipo, props.item);
    if (!dentroDoApp) return;
    const j = getCurrentWebviewWindow();
    const p1 = await j.listen("calendario-mudou", recarregar);
    const p2 = await j.listen("tarefas-mudaram", recarregar);
    const p3 = await j.listen<{ tipo: string; id: number }>("abrir-item", (e) => abrirItem(e.payload.tipo, e.payload.id));
    onCleanup(() => { p1(); p2(); p3(); });
  });
  onCleanup(() => window.removeEventListener("keydown", atalho));

  const diasDaGrade = () => (visao() === "dia" ? [inicioDoDia(foco())] : Array.from({ length: 7 }, (_, i) => somarDias(inicioDaSemana(foco()), i)));

  return (
    <div class="calendario">
      <aside class="lateral-cal">
        <div class="marca-cal"><Icone nome="hoje" tamanho={20} /> <span>Open Calendar</span></div>
        <MiniMes foco={foco()} escolher={(d) => setFoco(d)} />

        <div class="secao-cal">
          <span class="micro-label">Agendas</span>
          <button class="mini" title="Nova agenda" aria-label="Nova agenda" onClick={() => setCriandoAgenda(true)}><Icone nome="mais" tamanho={16} /></button>
        </div>
        <ul class="agendas">
          <For each={agendas()}>
            {(a) => (
              <li>
                <label class="agenda" title={a.erro ? `Não atualizou: ${a.erro}` : a.url ? `Assinada: ${a.url}` : a.nome}>
                  <input type="checkbox" checked={a.visivel} style={{ "--cor": a.cor }} onChange={(e) => mudarAgenda({ ...a, visivel: e.currentTarget.checked })} />
                  <span class="nome">{a.nome}</span>
                  <Show when={a.url}><Icone nome="repetir" tamanho={13} /></Show>
                  <Show when={a.erro}><span class="erro-agenda" aria-label="Erro ao atualizar">!</span></Show>
                </label>
                <span class="acoes">
                  <Show when={a.url}><button class="mini" title="Atualizar agora" aria-label={`Atualizar ${a.nome}`} onClick={() => calApi.atualizarAssinaturas(a.id, true).then(() => avisar("Atualizando…"))}><Icone nome="voltar" tamanho={14} /></button></Show>
                  <button class="mini" title="Exportar .ics" aria-label={`Exportar ${a.nome}`} onClick={() => exportar(a)}><Icone nome="exportar" tamanho={14} /></button>
                  <button class="mini" title={a.url ? "Parar de assinar" : "Apagar agenda"} aria-label={`Apagar ${a.nome}`} onClick={() => apagarAgenda(a)}><Icone nome="lixeira" tamanho={14} /></button>
                </span>
              </li>
            )}
          </For>
          <li>
            <label class="agenda">
              <input type="checkbox" checked={periodo()?.mostrar_tarefas ?? true} style={{ "--cor": "#1aa3d6" }} onChange={(e) => mostrarTarefas(e.currentTarget.checked)} />
              <span class="nome">Tarefas do Open Tasks</span>
            </label>
          </li>
        </ul>
        <Show when={criandoAgenda()}>
          <input class="campo" placeholder="Nome da agenda" aria-label="Nome da agenda" ref={(el) => setTimeout(() => el.focus())}
            onKeyDown={(e) => { if (e.key === "Enter") criarAgenda(e.currentTarget.value); if (e.key === "Escape") setCriandoAgenda(false); }}
            onBlur={(e) => criarAgenda(e.currentTarget.value)} />
        </Show>
        <div class="botoes-cal">
          <button class="item-cal" onClick={() => setAssinando(true)}><Icone nome="repetir" /> Assinar por link</button>
          <button class="item-cal" onClick={importar}><Icone nome="importar" /> Importar .ics</button>
        </div>

        <div class="secao-cal"><span class="micro-label">Próximos 7 dias</span></div>
        <Show when={(proximos()?.eventos.length ?? 0) > 0} fallback={<p class="dica">Nada marcado.</p>}>
          <ul class="proximos">
            <For each={proximos()?.eventos.slice(0, 8)}>
              {(o) => (
                <li><button onClick={() => { setFoco(o.inicio); abrirOcorrencia(o); }}>
                  <span class="ponto" style={{ background: o.cor }} />
                  <span class="quando">{mesmoDia(o.inicio, Date.now()) ? "Hoje" : new Intl.DateTimeFormat("pt-BR", { weekday: "short", day: "2-digit" }).format(o.inicio).replace(".", "")}{o.dia_inteiro ? "" : ` ${hora(o.inicio)}`}</span>
                  <span class="t">{o.titulo}</span>
                </button></li>
              )}
            </For>
          </ul>
        </Show>
      </aside>

      <section class="principal-cal">
        <header class="topo-cal">
          <button class="botao" onClick={() => setFoco(Date.now())} title="Hoje (T)">Hoje</button>
          <button class="icone-botao" aria-label="Anterior" title="Anterior (←)" onClick={() => setFoco(andar(visao(), foco(), -1))}>‹</button>
          <button class="icone-botao" aria-label="Próximo" title="Próximo (→)" onClick={() => setFoco(andar(visao(), foco(), 1))}>›</button>
          <h1>{tituloDoPeriodo(visao(), foco())}</h1>
          <div class="segmentado" role="radiogroup" aria-label="Visão">
            <For each={[["mes", "Mês", "M"], ["semana", "Semana", "S"], ["dia", "Dia", "D"]] as const}>
              {([v, nome, k]) => <button role="radio" aria-checked={visao() === v} classList={{ ativo: visao() === v }} title={`${nome} (${k})`} onClick={() => setVisao(v)}>{nome}</button>}
            </For>
          </div>
          <button class="botao primario" onClick={() => criar()} title="Novo evento (Ctrl+N)"><Icone nome="mais" tamanho={16} /> Novo evento</button>
        </header>

        <Show when={visao() === "mes"} fallback={
          <Show when={diasDaGrade()} keyed>
            {(dias) => (
              <Grade dias={dias} eventos={eventos()} tarefas={tarefas()} abrir={abrirOcorrencia} criar={(a, b, di) => criar(a, b, di)} mover={mover}
                irParaDia={(d) => { setFoco(d); setVisao("dia"); }} Tarefa={Tarefa} />
            )}
          </Show>
        }>
          <Mes foco={foco()} eventos={eventos()} tarefas={tarefas()} abrir={abrirOcorrencia} Tarefa={Tarefa}
            criarNoDia={(d) => criar(d + 9 * 60 * 60 * 1000)} irParaDia={(d) => { setFoco(d); setVisao("dia"); }}
            moverParaDia={(o, d) => { const delta = inicioDoDia(d) - inicioDoDia(o.inicio); if (delta) mover(o, somarDias(o.inicio, Math.round(delta / DIA)), somarDias(o.fim, Math.round(delta / DIA))); }} />
        </Show>
      </section>

      <Show when={aberto()} keyed>
        {(a) => (
          <EventoDialogo evento={a.evento} ocorrencia={a.ocorrencia} somenteLeitura={a.leitura} agendas={agendas() ?? []}
            salvar={(e) => { setAberto(null); a.evento.id ? salvar(e, a.ocorrencia) : tentar(async () => { await calApi.salvar(e, "todos", null); recarregar(); }); }}
            apagar={() => { setAberto(null); apagar(a.evento, a.ocorrencia); }} fechar={() => setAberto(null)} />
        )}
      </Show>
      <Show when={pergunta()} keyed>
        {(p) => <PerguntaAlcance acao={p.acao} escolher={(a) => { setPergunta(null); if (a) p.fazer(a); }} />}
      </Show>
      <Show when={assinando()}>
        <Assinar cor={novaCor()} fechar={() => setAssinando(false)} feito={(nome) => { setAssinando(false); recarregarAgendas(); avisar(`Assinando "${nome}". Os eventos aparecem em instantes.`); }} erro={avisar} />
      </Show>
      <Show when={aviso()}><div class="aviso-cal" role="status">{aviso()}</div></Show>
    </div>
  );
}

function MiniMes(props: { foco: number; escolher: (d: number) => void }) {
  const [mes, setMes] = createSignal(props.foco);
  const grade = () => gradeDoMes(mes());
  const doMes = (d: number) => new Date(d).getMonth() === new Date(mes()).getMonth();
  return (
    <div class="mini-mes">
      <div class="mini-topo">
        <span>{tituloDoPeriodo("mes", mes())}</span>
        <button class="mini" aria-label="Mês anterior" onClick={() => setMes(andar("mes", mes(), -1))}>‹</button>
        <button class="mini" aria-label="Próximo mês" onClick={() => setMes(andar("mes", mes(), 1))}>›</button>
      </div>
      <div class="mini-grade">
        <For each={["D", "S", "T", "Q", "Q", "S", "S"]}>{(d) => <span class="sem">{d}</span>}</For>
        <For each={grade()}>
          {(d) => <button classList={{ fora: !doMes(d), hoje: mesmoDia(d, Date.now()), foco: mesmoDia(d, props.foco) }} onClick={() => props.escolher(d)}>{new Date(d).getDate()}</button>}
        </For>
      </div>
    </div>
  );
}

function Mes(props: {
  foco: number; eventos: Ocorrencia[]; tarefas: TarefaNoDia[];
  abrir: (o: Ocorrencia) => void; criarNoDia: (d: number) => void; irParaDia: (d: number) => void;
  moverParaDia: (o: Ocorrencia, d: number) => void; Tarefa: (p: { t: TarefaNoDia }) => any;
}) {
  const [arrastando, setArrastando] = createSignal<Ocorrencia | null>(null);
  const [alvo, setAlvo] = createSignal<number | null>(null);
  const doDia = (d: number) => props.eventos.filter((o) => o.inicio < somarDias(d, 1) && Math.max(o.fim, o.inicio + 1) > d);
  const mesAtual = () => new Date(props.foco).getMonth();
  const MAX = 3;
  return (
    <div class="mes">
      <For each={["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]}>{(d) => <span class="sem">{d}</span>}</For>
      <For each={gradeDoMes(props.foco)}>
        {(d) => {
          const itens = () => doDia(d);
          const tarefas = () => props.tarefas.filter((t) => mesmoDia(t.prazo, d));
          const sobra = () => Math.max(0, itens().length + tarefas().length - MAX);
          return (
            <div class="dia-mes" classList={{ fora: new Date(d).getMonth() !== mesAtual(), hoje: mesmoDia(d, Date.now()), alvo: alvo() === d }}
              onClick={(e) => e.target === e.currentTarget && props.criarNoDia(d)}
              onDragOver={(e) => { if (arrastando()) { e.preventDefault(); setAlvo(d); } }}
              onDragLeave={() => setAlvo(null)}
              onDrop={(e) => { e.preventDefault(); const o = arrastando(); setArrastando(null); setAlvo(null); if (o) props.moverParaDia(o, d); }}>
              <button class="num" onClick={() => props.irParaDia(d)} aria-label={`Ver o dia ${new Date(d).getDate()}`}>{new Date(d).getDate()}</button>
              <For each={itens().slice(0, MAX)}>
                {(o) => (
                  <button class="chip" classList={{ cheio: o.dia_inteiro }} style={{ "--cor": o.cor }} draggable={!o.somente_leitura}
                    onDragStart={(e) => { setArrastando(o); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", o.titulo); }}
                    onDragEnd={() => { setArrastando(null); setAlvo(null); }}
                    onClick={() => props.abrir(o)} title={o.titulo}>
                    <Show when={!o.dia_inteiro}><span class="h">{hora(o.inicio)}</span></Show>{o.titulo}
                  </button>
                )}
              </For>
              <For each={tarefas().slice(0, Math.max(0, MAX - itens().length))}>{(t) => <props.Tarefa t={t} />}</For>
              <Show when={sobra() > 0}><button class="mais" onClick={() => props.irParaDia(d)}>+{sobra()} mais</button></Show>
            </div>
          );
        }}
      </For>
    </div>
  );
}

function Assinar(props: { cor: string; fechar: () => void; feito: (nome: string) => void; erro: (m: string) => void }) {
  let dlg: HTMLDialogElement | undefined;
  const [nome, setNome] = createSignal("");
  const [url, setUrl] = createSignal("");
  onMount(() => dlg?.showModal());
  const ir = async () => {
    const n = nome().trim() || "Calendário assinado";
    try { await calApi.assinar(n, props.cor, url()); dlg?.close(); props.feito(n); } catch (e) { props.erro(String(e)); }
  };
  return (
    <dialog ref={dlg} class="cal-dialogo assinar card" onCancel={(e) => { e.preventDefault(); dlg?.close(); props.fechar(); }}>
      <h2>Assinar calendário por link</h2>
      <p class="sub">Cole o link .ics (https:// ou webcal://). O Open Office baixa agora e a cada 6 horas. Esses eventos são só para ler.</p>
      <input class="campo" placeholder="https://… ou webcal://…" aria-label="Link do calendário" value={url()} onInput={(e) => setUrl(e.currentTarget.value)} ref={(el) => setTimeout(() => el.focus())} />
      <input class="campo" placeholder="Nome (ex.: Feriados)" aria-label="Nome da agenda" value={nome()} onInput={(e) => setNome(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && ir()} />
      <footer>
        <span class="espaco" />
        <button class="botao fantasma" onClick={() => { dlg?.close(); props.fechar(); }}>Cancelar</button>
        <button class="botao primario" disabled={!url().trim()} onClick={ir}>Assinar</button>
      </footer>
    </dialog>
  );
}