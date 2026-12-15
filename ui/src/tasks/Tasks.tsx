import { For, Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { tarefasApi, type Filtro, type Tarefa } from "./api";
import { inicioDoDia, mover, textoDaRepeticao, textoDoPrazo } from "./datas";
import Detalhe from "./Detalhe";
import Quadro from "./Quadro";
import "./tasks.css";

const MOD = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl+";
export type Aviso = { texto: string; acao?: { nome: string; fazer: () => void } };

export default function Tasks(props: { tipo: string | null; item: number | null }) {
  const [dados, { refetch: recarregarListas }] = createResource(() => tarefasApi.listas().catch(() => ({ listas: [], hoje: 0, etiquetas: [] })));
  const [filtro, setFiltro] = createSignal<Filtro>({ tipo: "hoje" });
  const [concluidas, setConcluidas] = createSignal(false);
  const [modo, setModo] = createSignal<"lista" | "quadro">("lista");
  const [selecionada, setSelecionada] = createSignal<number | null>(null);
  const [criandoLista, setCriandoLista] = createSignal(false);
  const [renomeando, setRenomeando] = createSignal<number | null>(null);
  const [aviso, setAviso] = createSignal<Aviso | null>(null);
  const [arrastando, setArrastando] = createSignal<number | null>(null);

  const quadro = () => filtro().tipo === "lista" && modo() === "quadro";
  const filtroEfetivo = createMemo<Filtro>(() => {
    const f = filtro();
    return f.tipo === "lista" ? { ...f, concluidas: concluidas() || modo() === "quadro" } : f;
  });
  const [tarefas, { refetch: recarregarTarefas, mutate }] = createResource(filtroEfetivo, (f) => tarefasApi.listar(f).catch(() => []));

  let campoNova: HTMLInputElement | undefined;
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  const avisar = (a: Aviso) => {
    clearTimeout(esperaAviso);
    setAviso(a);
    esperaAviso = setTimeout(() => setAviso(null), 6000);
  };
  const tentar = async (fazer: () => Promise<unknown>) => {
    try {
      await fazer();
    } catch (e) {
      avisar({ texto: String(e) });
    }
  };
  const recarregar = () => {
    recarregarListas();
    recarregarTarefas();
  };

  const listaAtual = () => {
    const f = filtro();
    return f.tipo === "lista" ? dados()?.listas.find((l) => l.id === f.id) : undefined;
  };
  const titulo = () => {
    const f = filtro();
    if (f.tipo === "hoje") return "Hoje";
    if (f.tipo === "etiqueta") return `#${f.nome}`;
    return listaAtual()?.nome ?? "Lista";
  };
  const escolher = (f: Filtro) => {
    setFiltro(f);
    setSelecionada(null);
    if (f.tipo === "lista") tarefasApi.abrirLista(f.id).catch(() => {});
  };
  const mesmo = (f: Filtro) => {
    const a = filtro();
    return a.tipo === f.tipo && (a.tipo !== "lista" || (f.tipo === "lista" && a.id === f.id)) && (a.tipo !== "etiqueta" || (f.tipo === "etiqueta" && a.nome === f.nome));
  };

  // ---------- tarefas ----------
  const adicionar = (el: HTMLInputElement) => tentar(async () => {
    const texto = el.value.trim();
    if (!texto) return;
    const f = filtro();
    let lista = f.tipo === "lista" ? f.id : dados()?.listas[0]?.id;
    if (!lista) lista = await tarefasApi.criarLista("Tarefas");
    el.value = "";
    await tarefasApi.criar(lista, null, texto, f.tipo === "hoje" ? inicioDoDia(Date.now()) : null);
    recarregar();
  });
  const concluir = (t: Tarefa) => tentar(async () => {
    const r = await tarefasApi.concluir(t.id, !t.feita);
    recarregar();
    if (r.repetiu && r.prazo !== null) avisar({ texto: `Feito. Próxima vez: ${textoDoPrazo(r.prazo, t.prazo_com_hora).texto}.` });
    else if (!t.feita && !concluidas())
      avisar({ texto: "Tarefa concluída.", acao: { nome: "Desfazer", fazer: () => tentar(async () => { await tarefasApi.concluir(t.id, false); recarregar(); }) } });
  });

  // Arrastar para reordenar (só dentro de uma lista).
  const podeArrastar = () => filtro().tipo === "lista" && !concluidas();
  const soltar = (alvo: number) => tentar(async () => {
    const de = arrastando();
    setArrastando(null);
    const l = tarefas() ?? [];
    const i = l.findIndex((t) => t.id === de);
    const j = l.findIndex((t) => t.id === alvo);
    if (i < 0 || j < 0 || i === j) return;
    const nova = mover(l, i, j);
    mutate(nova);
    await tarefasApi.reordenar(nova.map((t) => t.id));
  });

  // ---------- listas ----------
  const criarLista = (nome: string) => tentar(async () => {
    setCriandoLista(false);
    if (!nome.trim()) return;
    const id = await tarefasApi.criarLista(nome);
    await recarregarListas();
    escolher({ tipo: "lista", id, concluidas: false });
  });
  const renomearLista = (id: number, nome: string) => tentar(async () => {
    setRenomeando(null);
    if (nome.trim()) await tarefasApi.renomearLista(id, nome);
    recarregarListas();
  });
  const apagarLista = (id: number, nome: string, pendentes: number) => tentar(async () => {
    const ok = await ask(
      pendentes ? `A lista "${nome}" e as ${pendentes} tarefas dela vão ser apagadas. Não dá para desfazer.` : `A lista "${nome}" vai ser apagada.`,
      { title: "Apagar lista?", kind: "warning", okLabel: "Apagar lista", cancelLabel: "Cancelar" },
    );
    if (!ok) return;
    await tarefasApi.apagarLista(id);
    if (mesmo({ tipo: "lista", id, concluidas: false })) escolher({ tipo: "hoje" });
    recarregar();
  });
  const exportarLista = (id: number, nome: string) => tentar(async () => {
    const arquivo = await save({ defaultPath: `${nome.replace(/[<>:"/\\|?*]/g, "-")}.md`, filters: [{ name: "Markdown", extensions: ["md"] }] });
    if (!arquivo) return;
    await tarefasApi.exportar(id, arquivo);
    avisar({ texto: "Lista exportada." });
  });
  const importar = () => tentar(async () => {
    const arquivo = await open({ filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }] });
    if (typeof arquivo !== "string") return;
    const id = await tarefasApi.importar(arquivo);
    await recarregarListas();
    escolher({ tipo: "lista", id, concluidas: false });
    avisar({ texto: "Lista importada." });
  });

  // ---------- início, eventos e atalhos ----------
  const atalho = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "n") {
      e.preventDefault();
      campoNova?.focus();
    }
    if (e.key === "Escape" && selecionada() !== null && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) setSelecionada(null);
  };
  const abrirItem = async (tipo: string | null, id: number) => {
    if (tipo === "tarefa") {
      const t = await tarefasApi.ler(id).catch(() => null);
      if (!t) return;
      escolher({ tipo: "lista", id: t.lista_id, concluidas: false });
      if (t.feita) setConcluidas(true);
      setSelecionada(t.pai_id ?? t.id);
    } else if (tipo === "lista") {
      escolher({ tipo: "lista", id, concluidas: false });
    }
  };
  onMount(async () => {
    window.addEventListener("keydown", atalho);
    const d = await tarefasApi.listas().catch(() => null);
    if (d && d.listas.length === 0) {
      await tarefasApi.criarLista("Tarefas").catch(() => {});
      recarregarListas();
    }
    if (props.item) abrirItem(props.tipo, props.item);
    if (!dentroDoApp) return;
    const janela = getCurrentWebviewWindow();
    const p1 = await janela.listen<{ tipo: string; id: number }>("abrir-item", (e) => abrirItem(e.payload.tipo, e.payload.id));
    const p2 = await janela.listen("tarefas-mudaram", () => recarregar());
    onCleanup(() => { p1(); p2(); });
  });
  onCleanup(() => window.removeEventListener("keydown", atalho));

  const vazio = () => {
    const f = filtro();
    if (f.tipo === "hoje") return "Nada para hoje. Tarefas com prazo para hoje ou atrasadas aparecem aqui.";
    if (f.tipo === "etiqueta") return "Nenhuma tarefa aberta com esta etiqueta.";
    return "Lista vazia. Escreva uma tarefa acima e aperte Enter.";
  };

  return (
    <div class="tasks" classList={{ "com-detalhe": selecionada() !== null }}>
      <nav class="lateral" aria-label="Listas">
        <div class="lateral-topo"><Icone nome="check" tamanho={20} /> <span>Open Tasks</span></div>
        <button class="item" classList={{ ativo: mesmo({ tipo: "hoje" }) }} onClick={() => escolher({ tipo: "hoje" })}>
          <Icone nome="hoje" /> <span class="nome">Hoje</span>
          <Show when={(dados()?.hoje ?? 0) > 0}><span class="conta destaque">{dados()!.hoje}</span></Show>
        </button>

        <div class="secao">
          <span class="micro-label">Listas</span>
          <button class="mini" title="Nova lista" aria-label="Nova lista" onClick={() => setCriandoLista(true)}><Icone nome="mais" tamanho={16} /></button>
        </div>
        <For each={dados()?.listas ?? []}>
          {(l) => (
            <Show when={renomeando() !== l.id} fallback={<CampoNome inicial={l.nome} aoConfirmar={(n) => renomearLista(l.id, n)} aoCancelar={() => setRenomeando(null)} />}>
              <div class="pasta">
                <button class="item" classList={{ ativo: mesmo({ tipo: "lista", id: l.id, concluidas: false }) }} onClick={() => escolher({ tipo: "lista", id: l.id, concluidas: false })}>
                  <Icone nome="lista" /> <span class="nome">{l.nome}</span>
                  <Show when={l.pendentes > 0}><span class="conta">{l.pendentes}</span></Show>
                </button>
                <span class="acoes">
                  <button class="mini" title="Renomear" aria-label={`Renomear ${l.nome}`} onClick={() => setRenomeando(l.id)}><Icone nome="lapis" tamanho={15} /></button>
                  <button class="mini" title="Exportar lista" aria-label={`Exportar ${l.nome}`} onClick={() => exportarLista(l.id, l.nome)}><Icone nome="exportar" tamanho={15} /></button>
                  <button class="mini" title="Apagar lista" aria-label={`Apagar ${l.nome}`} onClick={() => apagarLista(l.id, l.nome, l.pendentes)}><Icone nome="lixeira" tamanho={15} /></button>
                </span>
              </div>
            </Show>
          )}
        </For>
        <Show when={criandoLista()}>
          <CampoNome inicial="" aoConfirmar={criarLista} aoCancelar={() => setCriandoLista(false)} />
        </Show>

        <Show when={(dados()?.etiquetas ?? []).length > 0}>
          <div class="secao"><span class="micro-label">Etiquetas</span></div>
          <For each={dados()!.etiquetas}>
            {([nome, n]) => (
              <button class="item" classList={{ ativo: mesmo({ tipo: "etiqueta", nome }) }} onClick={() => escolher({ tipo: "etiqueta", nome })}>
                <Icone nome="etiqueta" /> <span class="nome">{nome}</span> <span class="conta">{n}</span>
              </button>
            )}
          </For>
        </Show>
        <div class="lateral-fim">
          <button class="item" onClick={importar}><Icone nome="importar" /> Importar .md</button>
        </div>
      </nav>

      <section class="principal" aria-label="Tarefas">
        <header class="topo-tarefas">
          <h1>{titulo()}</h1>
          <Show when={filtro().tipo === "lista"}>
            <Show when={modo() === "lista"}>
              <label class="alternar">
                <input type="checkbox" checked={concluidas()} onChange={(e) => setConcluidas(e.currentTarget.checked)} /> Mostrar concluídas
              </label>
            </Show>
            <div class="segmentado" role="radiogroup" aria-label="Ver como">
              <button role="radio" aria-checked={modo() === "lista"} classList={{ ativo: modo() === "lista" }} onClick={() => setModo("lista")}><Icone nome="lista" tamanho={16} /> Lista</button>
              <button role="radio" aria-checked={modo() === "quadro"} classList={{ ativo: modo() === "quadro" }} onClick={() => setModo("quadro")}><Icone nome="quadro" tamanho={16} /> Quadro</button>
            </div>
          </Show>
        </header>

        <Show when={!quadro()}>
          <div class="nova-tarefa">
            <Icone nome="mais" tamanho={18} />
            <input
              ref={campoNova}
              placeholder={filtro().tipo === "hoje" ? `Adicionar tarefa para hoje (${MOD}N)` : `Adicionar tarefa (${MOD}N)`}
              aria-label="Adicionar tarefa"
              onKeyDown={(e) => { if (e.key === "Enter") adicionar(e.currentTarget); if (e.key === "Escape") e.currentTarget.blur(); }}
            />
          </div>
          <Show when={(tarefas() ?? []).length > 0} fallback={<p class="vazio">{tarefas.loading ? "" : vazio()}</p>}>
            <ul class="tarefas">
              <For each={tarefas()}>
                {(t) => (
                  <li
                    class="tarefa"
                    classList={{ feita: t.feita, ativa: selecionada() === t.id, arrastando: arrastando() === t.id }}
                    draggable={podeArrastar()}
                    onDragStart={(e) => { setArrastando(t.id); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", String(t.id)); }}
                    onDragOver={(e) => { if (arrastando() !== null) e.preventDefault(); }}
                    onDrop={(e) => { e.preventDefault(); soltar(t.id); }}
                    onDragEnd={() => setArrastando(null)}
                  >
                    <Caixa tarefa={t} aoClicar={() => concluir(t)} />
                    <button class="corpo-tarefa" onClick={() => setSelecionada(t.id)}>
                      <span class="titulo">{t.titulo}</span>
                      <Meta tarefa={t} mostrarLista={filtro().tipo !== "lista"} />
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>

        <Show when={quadro() && listaAtual()} keyed>
          {(l) => (
            <Quadro
              listaId={l.id}
              tarefas={tarefas() ?? []}
              selecionar={setSelecionada}
              recarregar={recarregar}
              avisar={avisar}
            />
          )}
        </Show>
      </section>

      <Show when={selecionada()} keyed>
        {(id) => (
          <Detalhe
            id={id}
            listas={dados()?.listas ?? []}
            aoMudar={recarregar}
            aoFechar={() => setSelecionada(null)}
            avisar={avisar}
          />
        )}
      </Show>

      <Show when={aviso()}>
        {(a) => (
          <div class="aviso" role="status">
            <span>{a().texto}</span>
            <Show when={a().acao}>{(acao) => <button class="botao fantasma" onClick={() => { setAviso(null); acao().fazer(); }}>{acao().nome}</button>}</Show>
          </div>
        )}
      </Show>
    </div>
  );
}

export function Caixa(props: { tarefa: Tarefa; aoClicar: () => void }) {
  return (
    <button
      class={`caixa p${props.tarefa.prioridade}`}
      classList={{ marcada: props.tarefa.feita }}
      role="checkbox"
      aria-checked={props.tarefa.feita}
      aria-label={props.tarefa.feita ? `Reabrir ${props.tarefa.titulo}` : `Concluir ${props.tarefa.titulo}`}
      onClick={(e) => { e.stopPropagation(); props.aoClicar(); }}
    >
      <Show when={props.tarefa.feita}><Icone nome="check" tamanho={14} /></Show>
    </button>
  );
}

export function Meta(props: { tarefa: Tarefa; mostrarLista?: boolean }) {
  const t = () => props.tarefa;
  const prazo = () => (t().prazo !== null ? textoDoPrazo(t().prazo!, t().prazo_com_hora) : null);
  const tem = () => prazo() || t().lembrete || t().repeticao || t().sub_total || t().etiquetas.length || props.mostrarLista || t().notas;
  return (
    <Show when={tem()}>
      <span class="meta">
        <Show when={props.mostrarLista}><span>{t().lista}</span></Show>
        <Show when={prazo()}>{(p) => <span class={`prazo ${t().feita ? "" : p().situacao}`}>{p().texto}</span>}</Show>
        <Show when={t().lembrete && !t().feita}><span title="Lembrete"><Icone nome="sino" tamanho={13} /></span></Show>
        <Show when={t().repeticao}><span title={textoDaRepeticao(t().repeticao)}><Icone nome="repetir" tamanho={13} /></span></Show>
        <Show when={t().sub_total > 0}><span>{t().sub_feitas}/{t().sub_total}</span></Show>
        <Show when={t().notas.trim()}><span title="Tem notas"><Icone nome="notas" tamanho={13} /></span></Show>
        <For each={t().etiquetas}>{(e) => <span class="etq">#{e}</span>}</For>
      </span>
    </Show>
  );
}

export function CampoNome(props: { inicial: string; aoConfirmar: (nome: string) => void; aoCancelar: () => void; placeholder?: string }) {
  let feito = false;
  const fim = (fazer: () => void) => { if (!feito) { feito = true; fazer(); } };
  return (
    <input
      class="campo campo-pasta"
      style={{ "--nivel": 0 }}
      value={props.inicial}
      placeholder={props.placeholder ?? "Nome da lista"}
      aria-label={props.placeholder ?? "Nome da lista"}
      ref={(el) => setTimeout(() => { el.focus(); el.select(); })}
      onKeyDown={(e) => {
        if (e.key === "Enter") fim(() => props.aoConfirmar(e.currentTarget.value));
        if (e.key === "Escape") fim(props.aoCancelar);
      }}
      onBlur={(e) => fim(() => (e.currentTarget.value.trim() ? props.aoConfirmar(e.currentTarget.value) : props.aoCancelar()))}
    />
  );
}