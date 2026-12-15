import { For, Show, createResource, createSignal } from "solid-js";
import { ask } from "@tauri-apps/plugin-dialog";
import Icone from "../kit/Icone";
import { tarefasApi, type Tarefa } from "./api";
import { textoDoPrazo } from "./datas";
import { CampoNome, Meta, type Aviso } from "./Tasks";

export default function Quadro(props: {
  listaId: number;
  tarefas: Tarefa[];
  selecionar: (id: number) => void;
  recarregar: () => void;
  avisar: (a: Aviso) => void;
}) {
  const [colunas, { refetch }] = createResource(() => props.listaId, (id) => tarefasApi.colunas(id).catch(() => []));
  const [arrastando, setArrastando] = createSignal<number | null>(null);
  const [sobre, setSobre] = createSignal<{ coluna: number; antes: number | null } | null>(null);
  const [renomeando, setRenomeando] = createSignal<number | null>(null);
  const [criando, setCriando] = createSignal(false);

  const tentar = async (fazer: () => Promise<unknown>) => {
    try { await fazer(); } catch (e) { props.avisar({ texto: String(e) }); }
  };
  const daColuna = (colunaId: number) => {
    const cols = colunas() ?? [];
    return props.tarefas.filter((t) => {
      const c = t.coluna_id !== null && cols.some((x) => x.id === t.coluna_id) ? t.coluna_id : t.feita ? cols.at(-1)?.id : cols[0]?.id;
      return c === colunaId;
    });
  };

  /** Onde soltar: antes de qual cartão (pela altura do ponteiro). */
  const aoPassar = (e: DragEvent, colunaId: number, el: HTMLElement) => {
    if (arrastando() === null) return;
    e.preventDefault();
    const cartoes = [...el.querySelectorAll<HTMLElement>(".cartao:not(.arrastando)")];
    const antes = cartoes.find((c) => e.clientY < c.getBoundingClientRect().top + c.offsetHeight / 2);
    setSobre({ coluna: colunaId, antes: antes ? Number(antes.dataset.id) : null });
  };
  const soltar = (colunaId: number) => tentar(async () => {
    const id = arrastando();
    const alvo = sobre();
    setArrastando(null);
    setSobre(null);
    if (id === null) return;
    const ids = daColuna(colunaId).map((t) => t.id).filter((x) => x !== id);
    const pos = alvo?.antes !== null && alvo?.antes !== undefined ? ids.indexOf(alvo.antes) : ids.length;
    ids.splice(pos < 0 ? ids.length : pos, 0, id);
    const t = props.tarefas.find((x) => x.id === id);
    const r = await tarefasApi.moverColuna(id, colunaId, ids);
    props.recarregar();
    if (r.repetiu && r.prazo !== null && t) props.avisar({ texto: `Feito. Próxima vez: ${textoDoPrazo(r.prazo, t.prazo_com_hora).texto}.` });
  });

  const adicionar = (el: HTMLInputElement, colunaId: number) => tentar(async () => {
    const titulo = el.value.trim();
    if (!titulo) return;
    el.value = "";
    const id = await tarefasApi.criar(props.listaId, null, titulo, null);
    const cols = colunas() ?? [];
    if (colunaId !== cols[0]?.id) {
      await tarefasApi.moverColuna(id, colunaId, [...daColuna(colunaId).map((t) => t.id), id]);
    }
    props.recarregar();
  });
  const criarColuna = (nome: string) => tentar(async () => {
    setCriando(false);
    if (!nome.trim()) return;
    await tarefasApi.criarColuna(props.listaId, nome);
    refetch();
  });
  const renomear = (id: number, nome: string) => tentar(async () => {
    setRenomeando(null);
    if (nome.trim()) await tarefasApi.renomearColuna(id, nome);
    refetch();
  });
  const apagarColuna = (id: number, nome: string, n: number) => tentar(async () => {
    if ((colunas() ?? []).length <= 2) return props.avisar({ texto: "O quadro precisa de pelo menos 2 colunas." });
    const ok = await ask(n ? `A coluna "${nome}" vai ser apagada. As ${n} tarefas dela vão para a primeira coluna.` : `A coluna "${nome}" vai ser apagada.`,
      { title: "Apagar coluna?", kind: "warning", okLabel: "Apagar coluna", cancelLabel: "Cancelar" });
    if (!ok) return;
    await tarefasApi.apagarColuna(id);
    await refetch();
    props.recarregar();
  });

  return (
    <div class="quadro">
      <For each={colunas()}>
        {(col, i) => (
          <section
            class="coluna"
            classList={{ alvo: sobre()?.coluna === col.id, ultima: i() === (colunas()?.length ?? 0) - 1 }}
            onDragOver={(e) => aoPassar(e, col.id, e.currentTarget)}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(null); }}
            onDrop={(e) => { e.preventDefault(); soltar(col.id); }}
            aria-label={`Coluna ${col.nome}`}
          >
            <header>
              <Show when={renomeando() !== col.id} fallback={<CampoNome inicial={col.nome} placeholder="Nome da coluna" aoConfirmar={(n) => renomear(col.id, n)} aoCancelar={() => setRenomeando(null)} />}>
                <h2 onDblClick={() => setRenomeando(col.id)} title="Clique duas vezes para renomear">{col.nome}</h2>
                <span class="conta">{daColuna(col.id).length}</span>
                <span class="acoes">
                  <button class="mini" aria-label={`Renomear ${col.nome}`} title="Renomear" onClick={() => setRenomeando(col.id)}><Icone nome="lapis" tamanho={14} /></button>
                  <button class="mini" aria-label={`Apagar ${col.nome}`} title="Apagar coluna" onClick={() => apagarColuna(col.id, col.nome, daColuna(col.id).length)}><Icone nome="lixeira" tamanho={14} /></button>
                </span>
              </Show>
            </header>
            <div class="cartoes">
              <For each={daColuna(col.id)}>
                {(t) => (
                  <>
                    <Show when={sobre()?.coluna === col.id && sobre()?.antes === t.id}><div class="marca-soltar" /></Show>
                    <button
                      class="cartao"
                      classList={{ feita: t.feita, arrastando: arrastando() === t.id, [`p${t.prioridade}`]: true }}
                      data-id={t.id}
                      draggable={true}
                      onDragStart={(e) => { setArrastando(t.id); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", String(t.id)); }}
                      onDragEnd={() => { setArrastando(null); setSobre(null); }}
                      onClick={() => props.selecionar(t.id)}
                    >
                      <span class="titulo">{t.titulo}</span>
                      <Meta tarefa={t} />
                    </button>
                  </>
                )}
              </For>
              <Show when={sobre()?.coluna === col.id && sobre()?.antes === null}><div class="marca-soltar" /></Show>
            </div>
            <input class="campo nova-cartao" placeholder="Adicionar tarefa" aria-label={`Adicionar tarefa em ${col.nome}`}
              onKeyDown={(e) => e.key === "Enter" && adicionar(e.currentTarget, col.id)} />
          </section>
        )}
      </For>
      <div class="coluna-nova">
        <Show when={criando()} fallback={<button class="botao fantasma" onClick={() => setCriando(true)}><Icone nome="mais" tamanho={16} /> Nova coluna</button>}>
          <CampoNome inicial="" placeholder="Nome da coluna" aoConfirmar={criarColuna} aoCancelar={() => setCriando(false)} />
        </Show>
        <p class="dica">Arraste para a última coluna para concluir.</p>
      </div>
    </div>
  );
}