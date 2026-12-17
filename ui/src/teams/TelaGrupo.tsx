import { For, Show, createEffect, createSignal } from "solid-js";
import type { Conferencia, Par } from "./grupo";
import { corDe, iniciais } from "./texto";

function Quadro(p: { usuario: string; nome: string; stream: MediaStream | null; video: boolean; mudo?: boolean; legenda?: string; eu?: boolean }) {
  let v: HTMLVideoElement | undefined;
  let a: HTMLAudioElement | undefined;
  createEffect(() => {
    if (v) v.srcObject = p.stream;
    if (a) a.srcObject = p.stream;
  });
  const temVideo = () => p.video && !!p.stream?.getVideoTracks().length;
  return (
    <div class={"quadro" + (p.eu ? " meu" : "")} data-usuario={p.usuario}>
      <Show when={temVideo()} fallback={<span class="avatar-grande" style={{ background: corDe(p.usuario) }}>{iniciais(p.nome)}</span>}>
        <video ref={v} autoplay playsinline muted={p.eu} />
      </Show>
      <Show when={!p.eu && !temVideo()}><audio ref={a} autoplay /></Show>
      <span class="nome-quadro">{p.nome}{p.legenda ? ` · ${p.legenda}` : ""}</span>
    </div>
  );
}

/** Tela da chamada em grupo: um quadro por pessoa, o seu por último. */
export default function TelaGrupo(p: { conf: Conferencia; pares: Par[]; nomeSala: string; nomeDe: (u: string) => string; eu: string }) {
  const [mudo, setMudo] = createSignal(false);
  const [camera, setCamera] = createSignal(true);
  const legenda = (f: Par["fase"]) => (f === "em-curso" ? "" : "conectando…");
  return (
    <div class="chamada grupo" role="dialog" aria-label={`Chamada em grupo em ${p.nomeSala}`}>
      <div class="topo-grupo"><h2>{p.nomeSala}</h2><span>{p.pares.length + 1} na chamada</span></div>
      <div class={"grade-quadros n" + Math.min(p.pares.length + 1, 6)}>
        <Show when={!p.pares.length}><p class="esperando">Esperando mais gente entrar…</p></Show>
        <For each={p.pares}>{(x) => <Quadro usuario={x.usuario} nome={p.nomeDe(x.usuario)} stream={x.remoto} video={p.conf.video} legenda={legenda(x.fase)} />}</For>
        <Quadro usuario={p.eu} nome="Você" stream={p.conf.local} video={p.conf.video && camera()} eu />
      </div>
      <div class="controles-chamada">
        <button class={"redondo" + (mudo() ? " desligado" : "")} aria-pressed={mudo()} aria-label={mudo() ? "Ligar microfone" : "Desligar microfone"} title="Microfone"
          onClick={() => { setMudo(!mudo()); p.conf.mudo(mudo()); }}>{mudo() ? "🔇" : "🎤"}</button>
        <Show when={p.conf.video}>
          <button class={"redondo" + (!camera() ? " desligado" : "")} aria-pressed={!camera()} aria-label={camera() ? "Desligar câmera" : "Ligar câmera"} title="Câmera"
            onClick={() => { setCamera(!camera()); p.conf.camera(camera()); }}>{camera() ? "📷" : "🚫"}</button>
        </Show>
        <button class="redondo vermelho" aria-label="Sair da chamada" title="Sair da chamada" onClick={() => void p.conf.sair()}>✕</button>
      </div>
    </div>
  );
}