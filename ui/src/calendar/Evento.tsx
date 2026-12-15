import { For, Show, createSignal, onMount } from "solid-js";
import Icone from "../kit/Icone";
import { type Agenda, type Alcance, type Evento } from "./api";
import { DIAS_CURTOS, DIAS_RRULE, DIA, HORA, juntar, lerRegra, montarRegra, paraData, paraHora, textoDaRegra, type Repeticao } from "./datas";

export const LEMBRETES: { valor: number | null; nome: string }[] = [
  { valor: null, nome: "Sem lembrete" }, { valor: 0, nome: "Na hora" }, { valor: 5, nome: "5 minutos antes" },
  { valor: 10, nome: "10 minutos antes" }, { valor: 15, nome: "15 minutos antes" }, { valor: 30, nome: "30 minutos antes" },
  { valor: 60, nome: "1 hora antes" }, { valor: 1440, nome: "1 dia antes" },
];

/** Pergunta até onde vale a mudança num evento que repete. */
export function PerguntaAlcance(props: { acao: "mudar" | "apagar"; escolher: (a: Alcance | null) => void }) {
  let dlg: HTMLDialogElement | undefined;
  onMount(() => dlg?.showModal());
  const ir = (a: Alcance | null) => { dlg?.close(); props.escolher(a); };
  return (
    <dialog ref={dlg} class="cal-dialogo alcance card" onCancel={(e) => { e.preventDefault(); ir(null); }}>
      <h2>{props.acao === "apagar" ? "Apagar evento que repete" : "Mudar evento que repete"}</h2>
      <p class="sub">{props.acao === "apagar" ? "Quais vezes apagar?" : "A mudança vale para quais vezes?"}</p>
      <div class="opcoes">
        <button class="botao" onClick={() => ir("este")}>Só este</button>
        <button class="botao" onClick={() => ir("seguintes")}>Este e os seguintes</button>
        <button class="botao" onClick={() => ir("todos")}>Todos</button>
      </div>
      <button class="botao fantasma" onClick={() => ir(null)}>Cancelar</button>
    </dialog>
  );
}

export default function EventoDialogo(props: {
  evento: Evento;
  /** Início desta vez, quando o evento repete. */
  ocorrencia: number | null;
  somenteLeitura: boolean;
  agendas: Agenda[];
  salvar: (e: Evento) => void;
  apagar: () => void;
  fechar: () => void;
}) {
  let dlg: HTMLDialogElement | undefined;
  const e0 = props.evento;
  const [titulo, setTitulo] = createSignal(e0.titulo);
  const [agenda, setAgenda] = createSignal(e0.agenda_id);
  const [diaInteiro, setDiaInteiro] = createSignal(e0.dia_inteiro);
  const [dataIni, setDataIni] = createSignal(paraData(e0.inicio));
  const [horaIni, setHoraIni] = createSignal(paraHora(e0.inicio));
  const [dataFim, setDataFim] = createSignal(paraData(e0.dia_inteiro ? e0.fim - DIA : e0.fim));
  const [horaFim, setHoraFim] = createSignal(paraHora(e0.fim));
  const [rep, setRep] = createSignal<Repeticao>(lerRegra(e0.regra, e0.inicio));
  const [lembrete, setLembrete] = createSignal<number | null>(e0.lembrete_min);
  const [local, setLocal] = createSignal(e0.local);
  const [notas, setNotas] = createSignal(e0.notas);
  const [erro, setErro] = createSignal("");
  const editaveis = () => props.agendas.filter((a) => !a.url);
  const novo = e0.id === 0;

  onMount(() => dlg?.showModal());
  const fechar = () => { dlg?.close(); props.fechar(); };

  const montar = (): Evento | null => {
    const ini = diaInteiro() ? juntar(dataIni(), "") : juntar(dataIni(), horaIni());
    let fim = diaInteiro() ? juntar(dataFim(), "") : juntar(dataFim(), horaFim());
    if (ini === null || fim === null) { setErro("Confira as datas."); return null; }
    if (diaInteiro()) fim = new Date(new Date(fim).setDate(new Date(fim).getDate() + 1)).getTime();
    if (fim < ini) { setErro("O fim vem antes do início."); return null; }
    if (!titulo().trim()) { setErro("Dê um título ao evento."); return null; }
    return { ...e0, titulo: titulo().trim(), agenda_id: agenda(), dia_inteiro: diaInteiro(), inicio: ini, fim, regra: montarRegra(rep()), lembrete_min: lembrete(), local: local(), notas: notas() };
  };
  const salvar = () => { const e = montar(); if (e) { dlg?.close(); props.salvar(e); } };
  const mudarInicio = (data: string, hora: string) => {
    // mantém a duração ao mexer no início
    const antes = juntar(dataIni(), horaIni()), fim = juntar(dataFim(), horaFim()), novoIni = juntar(data, hora);
    setDataIni(data); setHoraIni(hora);
    if (antes !== null && fim !== null && novoIni !== null) { const n = novoIni + (fim - antes); setDataFim(paraData(n)); setHoraFim(paraHora(n)); }
  };
  const mudarRep = (p: Partial<Repeticao>) => setRep({ ...rep(), ...p });

  return (
    <dialog ref={dlg} class="cal-dialogo evento card" onCancel={(e) => { e.preventDefault(); fechar(); }} onClick={(e) => e.target === dlg && fechar()}>
      <header>
        <input class="titulo-evento" value={titulo()} placeholder="Título do evento" aria-label="Título do evento" disabled={props.somenteLeitura}
          ref={(el) => novo && setTimeout(() => el.focus())} onInput={(e) => setTitulo(e.currentTarget.value)} onKeyDown={(e) => e.key === "Enter" && salvar()} />
        <button class="icone-botao" onClick={fechar} aria-label="Fechar"><Icone nome="fechar" tamanho={16} /></button>
      </header>
      <Show when={props.somenteLeitura}><p class="aviso-leitura">Este evento vem de um calendário assinado por link e é só para ler.</p></Show>
      <fieldset disabled={props.somenteLeitura}>
        <div class="linha">
          <label class="rotulo">Agenda</label>
          <select class="campo" value={agenda()} onChange={(e) => setAgenda(Number(e.currentTarget.value))}>
            <For each={props.somenteLeitura ? props.agendas : editaveis()}>{(a) => <option value={a.id}>{a.nome}</option>}</For>
          </select>
        </div>
        <div class="linha">
          <label class="rotulo">Quando</label>
          <div class="quando">
            <label class="marcar"><input type="checkbox" checked={diaInteiro()} onChange={(e) => setDiaInteiro(e.currentTarget.checked)} /> Dia inteiro</label>
            <div class="juntos">
              <span class="ate de">de</span>
              <input class="campo" type="date" aria-label="Data de início" value={dataIni()} onChange={(e) => mudarInicio(e.currentTarget.value, horaIni())} />
              <Show when={!diaInteiro()}><input class="campo hora" type="time" step="900" aria-label="Hora de início" value={horaIni()} onChange={(e) => mudarInicio(dataIni(), e.currentTarget.value)} /></Show>
            </div>
            <div class="juntos">
              <span class="ate de">até</span>
              <input class="campo" type="date" aria-label="Data do fim" value={dataFim()} onChange={(e) => setDataFim(e.currentTarget.value)} />
              <Show when={!diaInteiro()}><input class="campo hora" type="time" step="900" aria-label="Hora do fim" value={horaFim()} onChange={(e) => setHoraFim(e.currentTarget.value)} /></Show>
            </div>
          </div>
        </div>
        <div class="linha">
          <label class="rotulo">Repetir</label>
          <div class="repetir">
            <div class="juntos">
              <select class="campo" aria-label="Repetição" value={rep().freq} onChange={(e) => mudarRep({ freq: e.currentTarget.value as Repeticao["freq"] })}>
                <option value="nao">Não repete</option><option value="DAILY">Diariamente</option><option value="WEEKLY">Semanalmente</option>
                <option value="MONTHLY">Mensalmente</option><option value="YEARLY">Anualmente</option>
              </select>
              <Show when={rep().freq !== "nao"}>
                <span class="ate">a cada</span>
                <input class="campo num" type="number" min="1" max="99" aria-label="Intervalo" value={rep().intervalo} onChange={(e) => mudarRep({ intervalo: Math.max(1, Number(e.currentTarget.value) || 1) })} />
                <span class="ate">{{ DAILY: "dia(s)", WEEKLY: "semana(s)", MONTHLY: "mês(es)", YEARLY: "ano(s)", nao: "" }[rep().freq]}</span>
              </Show>
            </div>
            <Show when={rep().freq === "WEEKLY"}>
              <div class="dias" role="group" aria-label="Dias da semana">
                <For each={DIAS_RRULE}>
                  {(d, i) => (
                    <button classList={{ ativo: rep().dias.includes(d) }} aria-pressed={rep().dias.includes(d)}
                      onClick={() => mudarRep({ dias: rep().dias.includes(d) ? rep().dias.filter((x) => x !== d) : [...rep().dias, d] })}>{DIAS_CURTOS[i()]}</button>
                  )}
                </For>
              </div>
            </Show>
            <Show when={rep().freq !== "nao"}>
              <div class="juntos">
                <select class="campo" aria-label="Termina" value={rep().fim} onChange={(e) => mudarRep({ fim: e.currentTarget.value as Repeticao["fim"] })}>
                  <option value="nunca">Nunca termina</option><option value="data">Termina em</option><option value="vezes">Termina depois de</option>
                </select>
                <Show when={rep().fim === "data"}><input class="campo" type="date" aria-label="Data do término" value={rep().ate} onChange={(e) => mudarRep({ ate: e.currentTarget.value })} /></Show>
                <Show when={rep().fim === "vezes"}><input class="campo num" type="number" min="1" aria-label="Número de vezes" value={rep().vezes} onChange={(e) => mudarRep({ vezes: Number(e.currentTarget.value) || 1 })} /><span class="ate">vezes</span></Show>
              </div>
              <span class="dica">{textoDaRegra(montarRegra(rep()), juntar(dataIni(), horaIni()) ?? e0.inicio)}</span>
            </Show>
          </div>
        </div>
        <div class="linha">
          <label class="rotulo">Lembrete</label>
          <select class="campo" aria-label="Lembrete" value={String(lembrete())} onChange={(e) => setLembrete(e.currentTarget.value === "null" ? null : Number(e.currentTarget.value))}>
            <For each={LEMBRETES}>{(l) => <option value={String(l.valor)}>{l.nome}</option>}</For>
          </select>
        </div>
        <div class="linha">
          <label class="rotulo">Local</label>
          <input class="campo" value={local()} placeholder="Onde vai ser" aria-label="Local" onInput={(e) => setLocal(e.currentTarget.value)} />
        </div>
        <div class="linha topo">
          <label class="rotulo">Notas</label>
          <textarea class="campo" rows={3} value={notas()} placeholder="Detalhes, links, o que levar" aria-label="Notas" onInput={(e) => setNotas(e.currentTarget.value)} />
        </div>
      </fieldset>
      <Show when={erro()}><p class="erro" role="alert">{erro()}</p></Show>
      <footer>
        <Show when={!novo && !props.somenteLeitura}>
          <button class="botao fantasma perigo" onClick={() => { dlg?.close(); props.apagar(); }}><Icone nome="lixeira" tamanho={16} /> Apagar</button>
        </Show>
        <span class="espaco" />
        <button class="botao fantasma" onClick={fechar}>{props.somenteLeitura ? "Fechar" : "Cancelar"}</button>
        <Show when={!props.somenteLeitura}><button class="botao primario" onClick={salvar}>{novo ? "Criar evento" : "Salvar"}</button></Show>
      </footer>
    </dialog>
  );
}

/** Evento novo começando na próxima hora cheia (ou no horário dado). */
export function eventoNovo(agendaId: number, inicio?: number, fim?: number, diaInteiro = false): Evento {
  const agora = new Date();
  const ini = inicio ?? new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), agora.getHours() + 1).getTime();
  return { id: 0, agenda_id: agendaId, titulo: "", local: "", notas: "", inicio: ini, fim: fim ?? ini + (diaInteiro ? DIA : HORA), dia_inteiro: diaInteiro, regra: null, lembrete_min: diaInteiro ? null : 10 };
}