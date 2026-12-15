import { For, Show, createResource, createSignal, onCleanup, onMount, untrack } from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { ask, open, save } from "@tauri-apps/plugin-dialog";
import { api, dentroDoApp } from "../api";
import { quandoFoi } from "../kit/tempo";
import Icone from "../kit/Icone";
import Editor, { type ControleEditor } from "./Editor";
import { arvore, notasApi, type Filtro, type Nota, type Versao } from "./api";
import "./notes.css";

const MAC = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);
const MOD = MAC ? "⌘" : "Ctrl+";

type Aviso = { texto: string; acao?: { nome: string; fazer: () => void } };

export default function Notes(props: { itemInicial: number | null }) {
  const [info] = createResource(() => api.info().catch(() => null));
  const [filtro, setFiltro] = createSignal<Filtro>({ tipo: "todas" });
  const [busca, setBusca] = createSignal("");
  const [consulta, setConsulta] = createSignal("");
  const [pastas, { refetch: recarregarPastas }] = createResource(() => notasApi.pastas().catch(() => []));
  const [etiquetas, { refetch: recarregarEtiquetas }] = createResource(() => notasApi.etiquetas().catch(() => []));
  const [lista, { refetch: recarregarLista }] = createResource(
    () => ({ f: filtro(), b: consulta() }),
    ({ f, b }) => notasApi.listar(f, b).catch(() => []),
  );
  const [aberta, setAberta] = createSignal<Nota | null>(null);
  const [chave, setChave] = createSignal<string | null>(null);
  const [status, setStatus] = createSignal<"salvo" | "editando" | "salvando" | "erro">("salvo");
  const [historico, setHistorico] = createSignal(false);
  const [versaoVista, setVersaoVista] = createSignal<Versao | null>(null);
  const [versoes, { refetch: recarregarVersoes }] = createResource(
    () => (historico() ? aberta()?.id : undefined),
    (id) => notasApi.versoes(id).catch(() => []),
  );
  const [criandoPasta, setCriandoPasta] = createSignal<number | null | undefined>(undefined);
  const [renomeando, setRenomeando] = createSignal<number | null>(null);
  const [aviso, setAviso] = createSignal<Aviso | null>(null);

  let campoBusca: HTMLInputElement | undefined;
  let editor: ControleEditor | undefined;
  let pendente: { id: number; texto: string } | null = null;
  let esperaSalvar: ReturnType<typeof setTimeout> | undefined;
  let esperaBusca: ReturnType<typeof setTimeout> | undefined;
  let esperaAviso: ReturnType<typeof setTimeout> | undefined;
  let geracao = 0;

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

  const resolverImagem = (src: string) => {
    const home = info()?.pasta_dados;
    if (!home || !src.startsWith("anexos/") || !dentroDoApp) return src;
    const sep = home.includes("\\") ? "\\" : "/";
    return convertFileSrc(home + sep + src.split("/").join(sep));
  };

  // ---------- salvar ----------
  async function salvarAgora() {
    clearTimeout(esperaSalvar);
    if (!pendente) return;
    const p = pendente;
    pendente = null;
    setStatus("salvando");
    try {
      const titulo = await notasApi.salvar(p.id, p.texto);
      setAberta((n) => (n && n.id === p.id ? { ...n, texto: p.texto, titulo } : n));
      setStatus(pendente ? "editando" : "salvo");
      recarregarLista();
    } catch (e) {
      pendente = pendente ?? p;
      setStatus("erro");
      avisar({ texto: `Não consegui salvar: ${e}` });
    }
  }
  const aoMudar = (texto: string) => {
    const n = aberta();
    if (!n) return;
    pendente = { id: n.id, texto };
    setStatus("editando");
    clearTimeout(esperaSalvar);
    esperaSalvar = setTimeout(salvarAgora, 500);
  };

  // ---------- abrir e criar ----------
  async function abrir(id: number, focar = false) {
    await salvarAgora();
    const n = await notasApi.ler(id).catch(() => null);
    setAberta(n);
    setVersaoVista(null);
    setChave(n ? `${n.id}:${++geracao}` : null);
    if (focar) setTimeout(() => editor?.focar(), 30);
  }
  async function nova() {
    const f = filtro();
    if (f.tipo === "lixeira") return;
    await tentar(async () => {
      if (f.tipo !== "todas" && f.tipo !== "pasta") setFiltro({ tipo: "todas" });
      const id = await notasApi.criar(f.tipo === "pasta" ? f.id : null);
      setBusca("");
      setConsulta("");
      recarregarLista();
      recarregarPastas();
      await abrir(id, true);
    });
  }
  const recarregarTudo = () => {
    recarregarLista();
    recarregarPastas();
    recarregarEtiquetas();
  };

  // ---------- ações da nota ----------
  const fixar = () => tentar(async () => {
    const n = aberta()!;
    await notasApi.fixar(n.id, !n.fixada);
    setAberta({ ...n, fixada: !n.fixada });
    recarregarLista();
  });
  const mover = (valor: string) => tentar(async () => {
    const n = aberta()!;
    const pastaId = valor ? Number(valor) : null;
    await notasApi.mover(n.id, pastaId);
    setAberta({ ...n, pasta_id: pastaId });
    recarregarLista();
    recarregarPastas();
  });
  const definirEtiquetas = (nomes: string[]) => tentar(async () => {
    const n = aberta()!;
    await notasApi.definirEtiquetas(n.id, nomes);
    const atual = await notasApi.ler(n.id);
    setAberta((x) => (x && atual ? { ...x, etiquetas: atual.etiquetas } : x));
    recarregarEtiquetas();
  });
  const apagar = () => tentar(async () => {
    await salvarAgora();
    const n = aberta()!;
    await notasApi.apagar(n.id);
    setAberta(null);
    setChave(null);
    recarregarTudo();
    avisar({
      texto: "Nota enviada para a lixeira.",
      acao: { nome: "Desfazer", fazer: () => tentar(async () => { await notasApi.restaurar(n.id); recarregarTudo(); await abrir(n.id); }) },
    });
  });
  const restaurar = () => tentar(async () => {
    const n = aberta()!;
    await notasApi.restaurar(n.id);
    recarregarTudo();
    await abrir(n.id);
    avisar({ texto: "Nota restaurada." });
  });
  const apagarDeVez = () => tentar(async () => {
    const n = aberta()!;
    const ok = await ask(`"${n.titulo || "Sem título"}" vai ser apagada para sempre. Não dá para desfazer.`, {
      title: "Apagar para sempre?", kind: "warning", okLabel: "Apagar para sempre", cancelLabel: "Cancelar",
    });
    if (!ok) return;
    await notasApi.apagarParaSempre(n.id);
    setAberta(null);
    setChave(null);
    recarregarLista();
  });
  const esvaziar = () => tentar(async () => {
    const ok = await ask("Todas as notas da lixeira vão ser apagadas para sempre. Não dá para desfazer.", {
      title: "Esvaziar a lixeira?", kind: "warning", okLabel: "Esvaziar lixeira", cancelLabel: "Cancelar",
    });
    if (!ok) return;
    const n = await notasApi.esvaziarLixeira();
    setAberta(null);
    setChave(null);
    recarregarLista();
    avisar({ texto: n === 1 ? "1 nota apagada para sempre." : `${n} notas apagadas para sempre.` });
  });
  const exportar = () => tentar(async () => {
    await salvarAgora();
    const n = aberta()!;
    const arquivo = await save({
      defaultPath: `${(n.titulo || "Sem título").replace(/[<>:"/\\|?*]/g, "-")}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (!arquivo) return;
    await notasApi.exportar(n.id, arquivo);
    avisar({ texto: "Nota exportada." });
  });
  const restaurarVersao = (v: Versao) => tentar(async () => {
    await salvarAgora();
    const n = aberta()!;
    await notasApi.restaurarVersao(n.id, v.id);
    await abrir(n.id);
    recarregarVersoes();
    recarregarLista();
    avisar({ texto: "Versão restaurada. O texto que estava antes ficou no histórico." });
  });

  // ---------- pastas ----------
  const criarPasta = (nome: string) => tentar(async () => {
    const pai = criandoPasta();
    setCriandoPasta(undefined);
    if (!nome.trim()) return;
    const id = await notasApi.criarPasta(nome, pai ?? null);
    recarregarPastas();
    setFiltro({ tipo: "pasta", id });
  });
  const renomearPasta = (id: number, nome: string) => tentar(async () => {
    setRenomeando(null);
    if (nome.trim()) await notasApi.renomearPasta(id, nome);
    recarregarPastas();
  });
  const apagarPasta = (id: number, nome: string) => tentar(async () => {
    const ok = await ask(`A pasta "${nome}" e as subpastas vão ser apagadas. As notas delas vão para a lixeira.`, {
      title: "Apagar pasta?", kind: "warning", okLabel: "Apagar pasta", cancelLabel: "Cancelar",
    });
    if (!ok) return;
    await salvarAgora();
    await notasApi.apagarPasta(id);
    const f = filtro();
    if (f.tipo === "pasta" && f.id === id) setFiltro({ tipo: "todas" });
    if (aberta() && aberta()!.pasta_id !== null) await abrir(aberta()!.id);
    recarregarTudo();
  });
  const exportarPasta = (id: number) => tentar(async () => {
    await salvarAgora();
    const destino = await open({ directory: true, title: "Escolha onde salvar a pasta" });
    if (typeof destino !== "string") return;
    const n = await notasApi.exportarPasta(id, destino);
    avisar({ texto: n === 1 ? "1 nota exportada." : `${n} notas exportadas.` });
  });
  const importar = () => tentar(async () => {
    const arquivos = await open({ multiple: true, filters: [{ name: "Markdown", extensions: ["md", "markdown", "txt"] }] });
    if (!arquivos || !arquivos.length) return;
    const f = filtro();
    const ids = await notasApi.importar(arquivos as string[], f.tipo === "pasta" ? f.id : null);
    if (f.tipo !== "pasta" && f.tipo !== "todas") setFiltro({ tipo: "todas" });
    recarregarTudo();
    if (ids.length) await abrir(ids[0]);
    avisar({ texto: ids.length === 1 ? "1 nota importada." : `${ids.length} notas importadas.` });
  });

  // ---------- títulos e filtros ----------
  const mesmoFiltro = (f: Filtro) => JSON.stringify(f) === JSON.stringify(filtro());
  const escolher = (f: Filtro) => {
    setFiltro(f);
    setBusca("");
    setConsulta("");
  };
  const tituloDaLista = () => {
    const f = filtro();
    if (f.tipo === "todas") return "Todas as notas";
    if (f.tipo === "fixadas") return "Fixadas";
    if (f.tipo === "lixeira") return "Lixeira";
    if (f.tipo === "etiqueta") return `#${f.nome}`;
    return pastas()?.find((p) => p.id === f.id)?.nome ?? "Pasta";
  };
  const vazioDaLista = () => {
    if (consulta()) return `Nada encontrado para “${consulta()}”.`;
    const f = filtro().tipo;
    if (f === "lixeira") return "A lixeira está vazia. Notas apagadas ficam aqui por 30 dias.";
    if (f === "fixadas") return "Nenhuma nota fixada. Use o alfinete no topo da nota.";
    if (f === "pasta") return "Esta pasta está vazia.";
    return `Nenhuma nota ainda. Crie a primeira com ${MOD}N.`;
  };
  const digitarBusca = (v: string) => {
    setBusca(v);
    clearTimeout(esperaBusca);
    esperaBusca = setTimeout(() => setConsulta(v.trim()), 150);
  };

  // ---------- atalhos, eventos e saída ----------
  const atalho = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "n") { e.preventDefault(); nova(); }
    if (k === "f") { e.preventDefault(); campoBusca?.focus(); campoBusca?.select(); }
  };
  onMount(async () => {
    window.addEventListener("keydown", atalho);
    if (props.itemInicial) abrir(props.itemInicial);
    if (!dentroDoApp) return;
    const janela = getCurrentWebviewWindow();
    const parar = await janela.listen<{ tipo: string; id: number }>("abrir-item", (e) => abrir(e.payload.id));
    const pararFechar = await janela.onCloseRequested(async () => { await salvarAgora(); });
    onCleanup(() => { parar(); pararFechar(); });
  });
  onCleanup(() => window.removeEventListener("keydown", atalho));
  window.addEventListener("beforeunload", () => { if (pendente) notasApi.salvar(pendente.id, pendente.texto); });

  const nomeDaPasta = (id: number | null) => (id === null ? "Sem pasta" : pastas()?.find((p) => p.id === id)?.nome ?? "Sem pasta");

  return (
    <div class="notes">
      {/* ---------- lateral ---------- */}
      <nav class="lateral" aria-label="Pastas e filtros">
        <div class="lateral-topo">
          <Icone nome="notas" tamanho={20} />
          <span>Open Notes</span>
        </div>
        <button class="item" classList={{ ativo: mesmoFiltro({ tipo: "todas" }) }} onClick={() => escolher({ tipo: "todas" })}>
          <Icone nome="notas" /> Todas as notas
        </button>
        <button class="item" classList={{ ativo: mesmoFiltro({ tipo: "fixadas" }) }} onClick={() => escolher({ tipo: "fixadas" })}>
          <Icone nome="alfinete" /> Fixadas
        </button>

        <div class="secao">
          <span class="micro-label">Pastas</span>
          <button class="mini" title="Nova pasta" aria-label="Nova pasta" onClick={() => setCriandoPasta(null)}>
            <Icone nome="mais" tamanho={16} />
          </button>
        </div>
        <For each={arvore(pastas() ?? [])}>
          {(p) => (
            <>
              <Show
                when={renomeando() !== p.id}
                fallback={<CampoNome inicial={p.nome} nivel={p.nivel} aoConfirmar={(n) => renomearPasta(p.id, n)} aoCancelar={() => setRenomeando(null)} />}
              >
                <div class="pasta" style={{ "--nivel": p.nivel }}>
                  <button class="item" classList={{ ativo: mesmoFiltro({ tipo: "pasta", id: p.id }) }} onClick={() => escolher({ tipo: "pasta", id: p.id })}>
                    <Icone nome="pasta" /> <span class="nome">{p.nome}</span>
                    <Show when={p.notas > 0}><span class="conta">{p.notas}</span></Show>
                  </button>
                  <span class="acoes">
                    <button class="mini" title="Nova subpasta" aria-label={`Nova subpasta em ${p.nome}`} onClick={() => setCriandoPasta(p.id)}><Icone nome="mais" tamanho={15} /></button>
                    <button class="mini" title="Renomear" aria-label={`Renomear ${p.nome}`} onClick={() => setRenomeando(p.id)}><Icone nome="lapis" tamanho={15} /></button>
                    <button class="mini" title="Exportar pasta" aria-label={`Exportar ${p.nome}`} onClick={() => exportarPasta(p.id)}><Icone nome="exportar" tamanho={15} /></button>
                    <button class="mini" title="Apagar pasta" aria-label={`Apagar ${p.nome}`} onClick={() => apagarPasta(p.id, p.nome)}><Icone nome="lixeira" tamanho={15} /></button>
                  </span>
                </div>
              </Show>
              <Show when={criandoPasta() === p.id}>
                <CampoNome inicial="" nivel={p.nivel + 1} aoConfirmar={criarPasta} aoCancelar={() => setCriandoPasta(undefined)} />
              </Show>
            </>
          )}
        </For>
        <Show when={criandoPasta() === null}>
          <CampoNome inicial="" nivel={0} aoConfirmar={criarPasta} aoCancelar={() => setCriandoPasta(undefined)} />
        </Show>
        <Show when={(pastas() ?? []).length === 0 && criandoPasta() === undefined}>
          <p class="dica">Nenhuma pasta. Use o + para criar.</p>
        </Show>

        <Show when={(etiquetas() ?? []).length > 0}>
          <div class="secao"><span class="micro-label">Etiquetas</span></div>
          <For each={etiquetas()}>
            {(e) => (
              <button class="item" classList={{ ativo: mesmoFiltro({ tipo: "etiqueta", nome: e.nome }) }} onClick={() => escolher({ tipo: "etiqueta", nome: e.nome })}>
                <Icone nome="etiqueta" /> <span class="nome">{e.nome}</span> <span class="conta">{e.notas}</span>
              </button>
            )}
          </For>
        </Show>

        <div class="lateral-fim">
          <button class="item" classList={{ ativo: mesmoFiltro({ tipo: "lixeira" }) }} onClick={() => escolher({ tipo: "lixeira" })}>
            <Icone nome="lixeira" /> Lixeira
          </button>
          <button class="item" onClick={importar}>
            <Icone nome="importar" /> Importar .md
          </button>
        </div>
      </nav>

      {/* ---------- lista ---------- */}
      <section class="lista" aria-label="Notas">
        <header class="lista-topo">
          <h1>{tituloDaLista()}</h1>
          <Show
            when={filtro().tipo !== "lixeira"}
            fallback={<Show when={(lista() ?? []).length > 0}><button class="botao fantasma perigo" onClick={esvaziar}>Esvaziar</button></Show>}
          >
            <button class="botao primario" onClick={nova} title={`Nova nota (${MOD}N)`} aria-label="Nova nota">
              <Icone nome="mais" tamanho={16} /> <span class="rotulo">Nova nota</span>
            </button>
          </Show>
        </header>
        <input
          ref={campoBusca}
          class="campo"
          type="search"
          placeholder={`Buscar (${MOD}F)`}
          aria-label="Buscar nas notas"
          value={busca()}
          onInput={(e) => digitarBusca(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === "Escape") { setBusca(""); setConsulta(""); } }}
        />
        <Show when={(lista() ?? []).length > 0} fallback={<p class="vazio">{lista.loading ? "" : vazioDaLista()}</p>}>
          <ul>
            <For each={lista()}>
              {(r) => (
                <li>
                  <button class="nota-item" classList={{ ativo: aberta()?.id === r.id }} onClick={() => abrir(r.id)}>
                    <span class="titulo">
                      <Show when={r.fixada}><Icone nome="alfinete" tamanho={13} /></Show>
                      {r.titulo || "Sem título"}
                    </span>
                    <Show when={r.trecho}><span class="trecho">{r.trecho}</span></Show>
                    <span class="quando">{quandoFoi(r.apagada_em ?? r.alterada_em)}</span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>

      {/* ---------- editor ---------- */}
      <section class="area" aria-label="Nota aberta">
        <Show
          when={aberta()}
          fallback={
            <div class="sem-nota">
              <p>Escolha uma nota na lista ou crie uma nova.</p>
              <Show when={filtro().tipo !== "lixeira"}>
                <button class="botao primario" onClick={nova}><Icone nome="mais" tamanho={16} /> Nova nota</button>
              </Show>
            </div>
          }
        >
          {(n) => (
            <>
              <Show when={n().apagada_em !== null}>
                <div class="faixa">
                  <span>Esta nota está na lixeira. Para editar, restaure.</span>
                  <button class="botao" onClick={restaurar}><Icone nome="voltar" tamanho={16} /> Restaurar</button>
                  <button class="botao fantasma perigo" onClick={apagarDeVez}>Apagar para sempre</button>
                </div>
              </Show>
              <header class="barra">
                <span class="status" aria-live="polite">
                  {{ salvo: "Salvo", editando: "Editando…", salvando: "Salvando…", erro: "Não salvo" }[status()]}
                </span>
                <Show when={n().apagada_em === null}>
                  <label class="mover" title="Pasta da nota">
                    <Icone nome="pasta" tamanho={16} />
                    <select value={n().pasta_id ?? ""} onChange={(e) => mover(e.currentTarget.value)} aria-label="Mover para a pasta">
                      <option value="">Sem pasta</option>
                      <For each={arvore(pastas() ?? [])}>
                        {(p) => <option value={p.id}>{"  ".repeat(p.nivel) + p.nome}</option>}
                      </For>
                    </select>
                  </label>
                  <button class="icone-botao" classList={{ ligado: n().fixada }} onClick={fixar} title={n().fixada ? "Desafixar" : "Fixar no topo"} aria-pressed={n().fixada}>
                    <Icone nome="alfinete" />
                  </button>
                  <button class="icone-botao" classList={{ ligado: historico() }} onClick={() => { setHistorico(!historico()); setVersaoVista(null); }} title="Histórico de versões" aria-pressed={historico()}>
                    <Icone nome="relogio" />
                  </button>
                  <button class="icone-botao" onClick={exportar} title="Exportar como .md"><Icone nome="exportar" /></button>
                  <button class="icone-botao" onClick={apagar} title="Enviar para a lixeira"><Icone nome="lixeira" /></button>
                </Show>
              </header>
              <Show when={n().apagada_em === null}>
                <Etiquetas nomes={n().etiquetas} aoMudar={definirEtiquetas} />
              </Show>
              <div class="corpo">
                <Show when={chave()} keyed>
                  {(_) => (
                    <Editor
                      texto={untrack(() => aberta()?.texto ?? "")}
                      somenteLeitura={untrack(() => aberta()?.apagada_em !== null)}
                      resolverImagem={resolverImagem}
                      aoMudar={aoMudar}
                      aoErro={(m) => avisar({ texto: m })}
                      controle={(c) => (editor = c)}
                    />
                  )}
                </Show>
                <Show when={historico() && n().apagada_em === null}>
                  <aside class="historico card" aria-label="Histórico">
                    <header>
                      <h2>Histórico</h2>
                      <button class="icone-botao" onClick={() => setHistorico(false)} aria-label="Fechar histórico"><Icone nome="fechar" tamanho={16} /></button>
                    </header>
                    <p class="dica">Uma versão a cada 10 minutos de edição, até 50.</p>
                    <Show when={(versoes() ?? []).length > 0} fallback={<p class="dica">{versoes.loading ? "" : "Ainda não há versões antigas desta nota."}</p>}>
                      <ul>
                        <For each={versoes()}>
                          {(v) => (
                            <li>
                              <button classList={{ ativo: versaoVista()?.id === v.id }} onClick={() => setVersaoVista(v)}>
                                {quandoFoi(v.criada_em)} · {new Date(v.criada_em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                              </button>
                            </li>
                          )}
                        </For>
                      </ul>
                    </Show>
                    <Show when={versaoVista()}>
                      {(v) => (
                        <div class="versao">
                          <pre>{v().texto}</pre>
                          <button class="botao primario" onClick={() => restaurarVersao(v())}><Icone nome="voltar" tamanho={16} /> Restaurar esta versão</button>
                        </div>
                      )}
                    </Show>
                  </aside>
                </Show>
              </div>
              <footer class="rodape-nota">
                Em {nomeDaPasta(n().pasta_id)} · criada {quandoFoi(n().criada_em)}
              </footer>
            </>
          )}
        </Show>
      </section>

      <Show when={aviso()}>
        {(a) => (
          <div class="aviso" role="status">
            <span>{a().texto}</span>
            <Show when={a().acao}>
              {(acao) => <button class="botao fantasma" onClick={() => { setAviso(null); acao().fazer(); }}>{acao().nome}</button>}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

function CampoNome(props: { inicial: string; nivel: number; aoConfirmar: (nome: string) => void; aoCancelar: () => void }) {
  let feito = false;
  const fim = (fazer: () => void) => { if (!feito) { feito = true; fazer(); } };
  return (
    <input
      class="campo campo-pasta"
      style={{ "--nivel": props.nivel }}
      value={props.inicial}
      placeholder="Nome da pasta"
      aria-label="Nome da pasta"
      ref={(el) => setTimeout(() => { el.focus(); el.select(); })}
      onKeyDown={(e) => {
        if (e.key === "Enter") fim(() => props.aoConfirmar(e.currentTarget.value));
        if (e.key === "Escape") fim(props.aoCancelar);
      }}
      onBlur={(e) => fim(() => (e.currentTarget.value.trim() ? props.aoConfirmar(e.currentTarget.value) : props.aoCancelar()))}
    />
  );
}

function Etiquetas(props: { nomes: string[]; aoMudar: (nomes: string[]) => void }) {
  const adicionar = (el: HTMLInputElement) => {
    const nome = el.value.trim().replace(/^#/, "").replace(/,$/, "").trim();
    el.value = "";
    if (nome && !props.nomes.includes(nome)) props.aoMudar([...props.nomes, nome]);
  };
  return (
    <div class="etiquetas">
      <Icone nome="etiqueta" tamanho={15} />
      <For each={props.nomes}>
        {(nome) => (
          <span class="pill etiqueta">
            {nome}
            <button aria-label={`Tirar a etiqueta ${nome}`} onClick={() => props.aoMudar(props.nomes.filter((n) => n !== nome))}>
              <Icone nome="fechar" tamanho={12} />
            </button>
          </span>
        )}
      </For>
      <input
        class="nova-etiqueta"
        placeholder="Adicionar etiqueta"
        aria-label="Adicionar etiqueta"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") { e.preventDefault(); adicionar(e.currentTarget); }
          if (e.key === "Backspace" && !e.currentTarget.value && props.nomes.length) props.aoMudar(props.nomes.slice(0, -1));
        }}
        onBlur={(e) => adicionar(e.currentTarget)}
      />
    </div>
  );
}