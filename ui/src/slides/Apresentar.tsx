import { Show, createEffect, createMemo, createSignal, onCleanup, onMount } from "solid-js";
import { ALTURA, LARGURA, passosDe, tema, type Apresentacao } from "./modelo";
import Vista from "./Vista";

export type Estado = { indice: number; passo: number; preto: boolean; fim: boolean };

/** Onde está a apresentação e o que fazer com cada tecla (igual nas duas janelas). */
export function proximo(a: Apresentacao, e: Estado): Estado | null {
  if (e.fim) return null;
  if (e.preto) return { ...e, preto: false };
  if (e.passo < passosDe(a.slides[e.indice]).length) return { ...e, passo: e.passo + 1 };
  if (e.indice < a.slides.length - 1) return { ...e, indice: e.indice + 1, passo: 0 };
  return { ...e, fim: true };
}
export function anterior(a: Apresentacao, e: Estado): Estado {
  if (e.fim) return { ...e, fim: false };
  if (e.passo > 0) return { ...e, passo: e.passo - 1 };
  if (e.indice > 0) return { ...e, indice: e.indice - 1, passo: passosDe(a.slides[e.indice - 1]).length };
  return e;
}
export function escondidos(a: Apresentacao, e: Estado): Set<string> {
  return new Set(passosDe(a.slides[e.indice]).slice(e.passo).map((x) => x.id));
}

/** Um slide em tela cheia, com transição e animações (usado na apresentação e na janela da plateia). */
export function Palco(props: { apresentacao: Apresentacao; estado: Estado; largura: number; altura: number; aoClicar?: () => void }) {
  const escala = () => Math.min(props.largura / LARGURA, props.altura / ALTURA);
  const s = () => props.apresentacao.slides[props.estado.indice];
  return (
    <div class="palco" onClick={() => props.aoClicar?.()}>
      <Show when={!props.estado.preto && !props.estado.fim} fallback={<Show when={props.estado.fim}><p class="fim">Fim da apresentação. Clique ou aperte Esc para sair.</p></Show>}>
        <Show when={s()} keyed>
          {(slide) => (
            <div class={`trans-${slide.transicao}`}>
              <Vista slide={slide} tema={tema(props.apresentacao.tema)} escala={escala()} escondidos={escondidos(props.apresentacao, props.estado)} animar />
            </div>
          )}
        </Show>
      </Show>
    </div>
  );
}

function relogio(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Tela cheia (só o slide) ou modo apresentador (atual, próximo, anotações e cronômetro). */
export default function Apresentar(props: {
  apresentacao: Apresentacao;
  inicio: number;
  apresentador: boolean;
  aoSair: () => void;
  aoMudar?: (e: Estado) => void;
  teclas?: (f: (tecla: string) => void) => () => void;
}) {
  const [estado, setEstado] = createSignal<Estado>({ indice: props.inicio, passo: 0, preto: false, fim: false });
  const [tela, setTela] = createSignal({ w: window.innerWidth, h: window.innerHeight });
  const [agora, setAgora] = createSignal(Date.now());
  const comeco = Date.now();
  const a = () => props.apresentacao;
  createEffect(() => props.aoMudar?.(estado()));

  const tecla = (k: string) => {
    if (["ArrowRight", "ArrowDown", " ", "Enter", "PageDown", "n", "N"].includes(k)) {
      const p = proximo(a(), estado());
      if (p) setEstado(p);
      else props.aoSair();
    } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"].includes(k)) setEstado(anterior(a(), estado()));
    else if (k === "Escape") props.aoSair();
    else if (k === "b" || k === "B" || k === ".") setEstado({ ...estado(), preto: !estado().preto });
    else if (k === "Home") setEstado({ indice: 0, passo: 0, preto: false, fim: false });
    else if (k === "End") setEstado({ indice: a().slides.length - 1, passo: passosDe(a().slides[a().slides.length - 1]).length, preto: false, fim: false });
  };
  const aoTeclar = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    tecla(e.key);
  };
  onMount(() => {
    const r = () => setTela({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", r);
    window.addEventListener("keydown", aoTeclar);
    const t = setInterval(() => setAgora(Date.now()), 1000);
    const parar = props.teclas?.(tecla);
    onCleanup(() => { window.removeEventListener("resize", r); window.removeEventListener("keydown", aoTeclar); clearInterval(t); parar?.(); });
  });

  const seguinte = createMemo(() => proximo(a(), estado()));
  const clicar = () => tecla("ArrowRight");

  return (
    <div class="apresentando" classList={{ apresentador: props.apresentador }}>
      <Show when={props.apresentador} fallback={<Palco apresentacao={a()} estado={estado()} largura={tela().w} altura={tela().h} aoClicar={clicar} />}>
        <div class="painel-apresentador">
          <div class="atual">
            <Palco apresentacao={a()} estado={estado()} largura={tela().w * 0.6} altura={tela().h - 140} aoClicar={clicar} />
          </div>
          <aside>
            <div class="micro-label">Próximo</div>
            <div class="seguinte">
              <Show when={seguinte() && !seguinte()!.fim} fallback={<p class="dica">Fim da apresentação</p>}>
                <Vista slide={a().slides[seguinte()!.indice]} tema={tema(a().tema)} escala={Math.min(0.36, (tela().w * 0.36) / LARGURA)} escondidos={escondidos(a(), seguinte()!)} />
              </Show>
            </div>
            <div class="micro-label">Anotações</div>
            <div class="notas-apresentador">{a().slides[estado().indice].notas || "Sem anotações neste slide."}</div>
          </aside>
        </div>
        <footer class="barra-apresentador">
          <button class="botao" onClick={() => tecla("ArrowLeft")} aria-label="Voltar">◀</button>
          <button class="botao primario" onClick={() => tecla("ArrowRight")} aria-label="Avançar">▶</button>
          <span>Slide {estado().indice + 1} de {a().slides.length}</span>
          <span class="tempo" title="Tempo de apresentação">{relogio(agora() - comeco)}</span>
          <span class="hora">{new Date(agora()).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
          <span class="espaco" />
          <button class="botao" onClick={() => tecla("b")}>{estado().preto ? "Mostrar tela" : "Escurecer tela"}</button>
          <button class="botao" onClick={props.aoSair}>Encerrar</button>
        </footer>
      </Show>
    </div>
  );
}