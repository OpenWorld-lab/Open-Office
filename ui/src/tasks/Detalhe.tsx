import { For, Show, createResource, createSignal, onCleanup } from "solid-js";
import { ask } from "@tauri-apps/plugin-dialog";
import Icone from "../kit/Icone";
import { quandoFoi } from "../kit/tempo";
import { tarefasApi, type Campos, type Lista, type Tarefa } from "./api";
import { PRIORIDADES, REPETICOES, deDataHora, paraData, paraHora } from "./datas";
import { Caixa, type Aviso } from "./Tasks";

const paraDataHora = (ms: number | null) => (ms === null ? "" : `${paraData(ms)}T${paraHora(ms)}`);

export default function Detalhe(props: {
  id: number;
  listas: Lista[];
  aoMudar: () => void;
  aoFechar: () => void;
  avisar: (a: Aviso) => void;
}) {
  const [tarefa, { mutate, refetch }] = createResource(() => props.id, (id) => tarefasApi.ler(id).catch(() => null));
  const [subs, { refetch: recarregarSubs }] = createResource(() => props.id, (id) => tarefasApi.subtarefas(id).catch(() => []));
  const [nDias, setNDias] = createSignal(2);
  let espera: ReturnType<typeof setTimeout> | undefined;
  let pendente: Partial<Campos> = {};

  const tentar = async (fazer: () => Promise<unknown>) => {
    try { await fazer(); } catch (e) { props.avisar({ texto: String(e) }); }
  };
  const campos = (t: Tarefa): Campos => ({
    titulo: t.titulo, notas: t.notas, prazo: t.prazo, prazo_com_hora: t.prazo_com_hora,
    lembrete: t.lembrete, repeticao: t.repeticao, prioridade: t.prioridade,
  });
  async function enviar() {
    clearTimeout(espera);
    const t = tarefa();
    if (!t || !Object.keys(pendente).length) return;
    const novo = { ...campos(t), ...pendente };
    pendente = {};
    if (!novo.titulo.trim()) return;
    await tentar(async () => {
      await tarefasApi.atualizar(t.id, novo);
      props.aoMudar();
    });
  }
  /** Muda já na tela; salva logo (ou depois de parar de digitar). */
  const mudar = (parcial: Partial<Campos>, demora = 0) => {
    const t = tarefa();
    if (!t) return;
    mutate({ ...t, ...parcial });
    pendente = { ...pendente, ...parcial };
    clearTimeout(espera);
    if (demora) espera = setTimeout(enviar, demora);
    else enviar();
  };
  onCleanup(() => { if (Object.keys(pendente).length) enviar(); });

  const concluir = (t: Tarefa) => tentar(async () => {
    await enviar();
    await tarefasApi.concluir(t.id, !t.feita);
    if (t.pai_id === null) await refetch();
    recarregarSubs();
    props.aoMudar();
  });
  const mudarPrazo = (data: string, hora: string) => {
    const prazo = deDataHora(data, hora);
    mudar({ prazo, prazo_com_hora: prazo !== null && !!hora });
  };
  const mudarRepeticao = (valor: string, n = nDias()) => {
    if (valor === "dias") mudar({ repeticao: `dias:${Math.min(365, Math.max(1, n))}` });
    else mudar({ repeticao: valor || null });
  };
  const valorRepeticao = () => {
    const r = tarefa()?.repeticao ?? "";
    return r.startsWith("dias:") ? "dias" : r;
  };
  const moverLista = (listaId: number) => tentar(async () => {
    await enviar();
    await tarefasApi.moverLista(props.id, listaId);
    await refetch();
    props.aoMudar();
  });
  const definirEtiquetas = (nomes: string[]) => tentar(async () => {
    await tarefasApi.definirEtiquetas(props.id, nomes);
    await refetch();
    props.aoMudar();
  });
  const novaSub = (el: HTMLInputElement) => tentar(async () => {
    const titulo = el.value.trim();
    if (!titulo) return;
    el.value = "";
    await tarefasApi.criar(tarefa()!.lista_id, props.id, titulo, null);
    recarregarSubs();
    props.aoMudar();
  });
  const apagarSub = (id: number) => tentar(async () => {
    await tarefasApi.apagar(id);
    recarregarSubs();
    props.aoMudar();
  });
  const apagar = () => tentar(async () => {
    const t = tarefa()!;
    const ok = await ask(
      t.sub_total ? `"${t.titulo}" e as ${t.sub_total} subtarefas vão ser apagadas. Não dá para desfazer.` : `"${t.titulo}" vai ser apagada. Não dá para desfazer.`,
      { title: "Apagar tarefa?", kind: "warning", okLabel: "Apagar tarefa", cancelLabel: "Cancelar" },
    );
    if (!ok) return;
    pendente = {};
    await tarefasApi.apagar(t.id);
    props.aoMudar();
    props.aoFechar();
  });

  return (
    <aside class="detalhe" aria-label="Detalhes da tarefa">
      <Show when={tarefa()} fallback={<p class="vazio">{tarefa.loading ? "" : "Essa tarefa não existe mais."}</p>}>
        {(t) => (
          <>
            <header class="detalhe-topo">
              <Caixa tarefa={t()} aoClicar={() => concluir(t())} />
              <textarea
                class="titulo-tarefa"
                rows={1}
                value={t().titulo}
                aria-label="Título da tarefa"
                onInput={(e) => { e.currentTarget.style.height = "auto"; e.currentTarget.style.height = `${e.currentTarget.scrollHeight}px`; mudar({ titulo: e.currentTarget.value }, 500); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
                onBlur={() => enviar()}
                ref={(el) => setTimeout(() => { el.style.height = `${el.scrollHeight}px`; })}
              />
              <button class="icone-botao" onClick={props.aoFechar} aria-label="Fechar detalhes"><Icone nome="fechar" tamanho={16} /></button>
            </header>

            <div class="campos">
              <label class="campo-linha">
                <span><Icone nome="lista" tamanho={16} /> Lista</span>
                <select class="campo" value={t().lista_id} onChange={(e) => moverLista(Number(e.currentTarget.value))}>
                  <For each={props.listas}>{(l) => <option value={l.id}>{l.nome}</option>}</For>
                </select>
              </label>

              <div class="campo-linha">
                <span><Icone nome="hoje" tamanho={16} /> Prazo</span>
                <div class="juntos">
                  <input class="campo" type="date" aria-label="Data do prazo" value={paraData(t().prazo)}
                    onChange={(e) => mudarPrazo(e.currentTarget.value, t().prazo_com_hora ? paraHora(t().prazo) : "")} />
                  <input class="campo hora" type="time" aria-label="Hora do prazo (opcional)" disabled={t().prazo === null}
                    value={t().prazo_com_hora ? paraHora(t().prazo) : ""}
                    onChange={(e) => mudarPrazo(paraData(t().prazo), e.currentTarget.value)} />
                  <Show when={t().prazo !== null}>
                    <button class="mini" aria-label="Tirar o prazo" title="Tirar o prazo" onClick={() => mudar({ prazo: null, prazo_com_hora: false })}><Icone nome="fechar" tamanho={14} /></button>
                  </Show>
                </div>
              </div>

              <div class="campo-linha">
                <span><Icone nome="sino" tamanho={16} /> Lembrete</span>
                <div class="juntos">
                  <input class="campo" type="datetime-local" aria-label="Lembrete" value={paraDataHora(t().lembrete)}
                    onChange={(e) => { const [d, h] = e.currentTarget.value.split("T"); mudar({ lembrete: deDataHora(d ?? "", h ?? "") }); }} />
                  <Show when={t().lembrete !== null}>
                    <button class="mini" aria-label="Tirar o lembrete" title="Tirar o lembrete" onClick={() => mudar({ lembrete: null })}><Icone nome="fechar" tamanho={14} /></button>
                  </Show>
                </div>
              </div>

              <div class="campo-linha">
                <span><Icone nome="repetir" tamanho={16} /> Repetir</span>
                <div class="juntos">
                  <select class="campo" aria-label="Repetição" value={valorRepeticao()} onChange={(e) => mudarRepeticao(e.currentTarget.value)}>
                    <For each={REPETICOES}>{(r) => <option value={r.valor}>{r.nome}</option>}</For>
                  </select>
                  <Show when={valorRepeticao() === "dias"}>
                    <input class="campo dias" type="number" min="1" max="365" aria-label="Número de dias"
                      value={Number(t().repeticao?.split(":")[1] ?? nDias())}
                      onChange={(e) => { setNDias(Number(e.currentTarget.value)); mudarRepeticao("dias", Number(e.currentTarget.value)); }} />
                    <span class="dica">dias</span>
                  </Show>
                </div>
              </div>

              <div class="campo-linha">
                <span><Icone nome="bandeira" tamanho={16} /> Prioridade</span>
                <div class="segmentado prioridade" role="radiogroup" aria-label="Prioridade">
                  <For each={PRIORIDADES}>
                    {(nome, i) => (
                      <button role="radio" aria-checked={t().prioridade === i()} classList={{ ativo: t().prioridade === i(), [`p${i()}`]: true }} onClick={() => mudar({ prioridade: i() })}>
                        {nome}
                      </button>
                    )}
                  </For>
                </div>
              </div>

              <div class="campo-linha">
                <span><Icone nome="etiqueta" tamanho={16} /> Etiquetas</span>
                <Etiquetas nomes={t().etiquetas} aoMudar={definirEtiquetas} />
              </div>
            </div>

            <Show when={t().pai_id === null}>
              <section class="subtarefas">
                <h2 class="micro-label">Subtarefas{subs()?.length ? ` · ${subs()!.filter((s) => s.feita).length}/${subs()!.length}` : ""}</h2>
                <ul>
                  <For each={subs()}>
                    {(s) => (
                      <li classList={{ feita: s.feita }}>
                        <Caixa tarefa={s} aoClicar={() => concluir(s)} />
                        <span class="titulo">{s.titulo}</span>
                        <button class="mini" aria-label={`Apagar subtarefa ${s.titulo}`} title="Apagar" onClick={() => apagarSub(s.id)}><Icone nome="fechar" tamanho={14} /></button>
                      </li>
                    )}
                  </For>
                </ul>
                <input class="campo nova-sub" placeholder="Adicionar subtarefa" aria-label="Adicionar subtarefa"
                  onKeyDown={(e) => e.key === "Enter" && novaSub(e.currentTarget)} />
              </section>
            </Show>

            <section class="notas-tarefa">
              <h2 class="micro-label">Notas</h2>
              <textarea class="campo" rows={6} placeholder="Detalhes, links, o que precisar. Aceita Markdown." value={t().notas}
                onInput={(e) => mudar({ notas: e.currentTarget.value }, 500)} onBlur={() => enviar()} />
            </section>

            <footer class="detalhe-fim">
              <span class="dica">{t().feita && t().feita_em ? `Concluída ${quandoFoi(t().feita_em!)}` : ""}</span>
              <button class="botao fantasma perigo" onClick={apagar}><Icone nome="lixeira" tamanho={16} /> Apagar tarefa</button>
            </footer>
          </>
        )}
      </Show>
    </aside>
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
      <For each={props.nomes}>
        {(nome) => (
          <span class="pill etiqueta">
            {nome}
            <button aria-label={`Tirar a etiqueta ${nome}`} onClick={() => props.aoMudar(props.nomes.filter((n) => n !== nome))}><Icone nome="fechar" tamanho={12} /></button>
          </span>
        )}
      </For>
      <input class="nova-etiqueta" placeholder="Adicionar" aria-label="Adicionar etiqueta"
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); adicionar(e.currentTarget); } }}
        onBlur={(e) => adicionar(e.currentTarget)} />
    </div>
  );
}