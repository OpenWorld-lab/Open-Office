import { For, Show, createResource, onCleanup, onMount } from "solid-js";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, dentroDoApp } from "../api";
import Icone from "../kit/Icone";
import { tarefasApi, type Tarefa } from "./api";
import { textoDoPrazo } from "./datas";
import { calApi } from "../calendar/api";
import "./tasks.css";

/** Janelinha no canto da tela com os lembretes que chegaram (specs/008). */
export default function Lembretes() {
  const [lembretes, { refetch }] = createResource(() => tarefasApi.lembretesNaTela().catch(() => []));
  const [eventos, { refetch: refetchEventos }] = createResource(() => calApi.avisosNaTela().catch(() => []));
  const fecharSeVazio = (l: Tarefa[], e: unknown[]) => { if (dentroDoApp && l.length === 0 && e.length === 0) getCurrentWebviewWindow().hide(); };
  const atualizar = async () => fecharSeVazio((await refetch()) ?? [], (await refetchEventos()) ?? []);
  const depois = async (fazer: () => Promise<unknown>) => {
    await fazer().catch(() => {});
    await atualizar();
  };
  const horaDe = (ms: number) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(ms);
  onMount(async () => {
    if (!dentroDoApp) return;
    const parar = await getCurrentWebviewWindow().listen("tarefas-mudaram", atualizar);
    onCleanup(parar);
  });

  return (
    <div class="lembretes">
      <For each={eventos()}>
        {(e) => (
          <article class="lembrete">
            <div class="lembrete-topo">
              <span class="ponto-evento" style={{ background: e.cor }} />
              <span class="titulo">{e.titulo}</span>
              <button class="mini" aria-label="Dispensar lembrete" title="Dispensar" onClick={() => depois(() => calApi.dispensar(e.evento_id, e.ocorrencia))}><Icone nome="fechar" tamanho={14} /></button>
            </div>
            <p class="dica">{e.agenda} · {e.dia_inteiro ? "dia inteiro" : horaDe(e.inicio)}</p>
            <div class="lembrete-acoes">
              <button class="botao" onClick={() => depois(() => calApi.adiar(e.evento_id, e.ocorrencia))}>Adiar 10 min</button>
              <button class="botao fantasma" onClick={() => depois(async () => { await calApi.dispensar(e.evento_id, e.ocorrencia); await api.abrirApp("open-calendar", e.evento_id, "evento"); })}>Abrir</button>
            </div>
          </article>
        )}
      </For>
      <Show when={(lembretes() ?? []).length > 0} fallback={<Show when={!(eventos() ?? []).length}><p class="vazio">Nenhum lembrete agora.</p></Show>}>
        <For each={lembretes()}>
          {(t) => (
            <article class="lembrete">
              <div class="lembrete-topo">
                <Icone nome="sino" tamanho={16} />
                <span class="titulo">{t.titulo}</span>
                <button class="mini" aria-label="Dispensar lembrete" title="Dispensar" onClick={() => depois(() => tarefasApi.dispensar(t.id))}><Icone nome="fechar" tamanho={14} /></button>
              </div>
              <p class="dica">
                {t.lista}
                <Show when={t.prazo !== null}> · prazo {textoDoPrazo(t.prazo!, t.prazo_com_hora).texto.toLowerCase()}</Show>
              </p>
              <div class="lembrete-acoes">
                <button class="botao primario" onClick={() => depois(() => tarefasApi.concluir(t.id, true))}><Icone nome="check" tamanho={16} /> Concluir</button>
                <button class="botao" onClick={() => depois(() => tarefasApi.adiar(t.id))}>Adiar 10 min</button>
                <button class="botao fantasma" onClick={() => depois(async () => { await tarefasApi.dispensar(t.id); await api.abrirApp("open-tasks", t.id, "tarefa"); })}>Abrir</button>
              </div>
            </article>
          )}
        </For>
      </Show>
    </div>
  );
}