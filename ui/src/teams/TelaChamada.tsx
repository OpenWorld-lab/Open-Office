import { Show, createEffect, createSignal, onCleanup } from "solid-js";
import { tocar, type Fase, type Ligacao } from "./chamada";
import { corDe, iniciais } from "./texto";

/** Tela da chamada: toca, atende, mostra vídeo e os controles. */
export default function TelaChamada(p: { lig: Ligacao; nome: string; fase: Fase; local: MediaStream | null; remoto: MediaStream | null }) {
  const [mudo, setMudo] = createSignal(false);
  const [camera, setCamera] = createSignal(true);
  const [segundos, setSegundos] = createSignal(0);
  let telaRemota: HTMLVideoElement | undefined;
  let telaLocal: HTMLVideoElement | undefined;
  let somRemoto: HTMLAudioElement | undefined;

  createEffect(() => {
    if (p.fase !== "tocando") return;
    const parar = tocar();
    onCleanup(parar);
  });
  createEffect(() => {
    if (p.fase !== "em-curso") return;
    const i = setInterval(() => setSegundos((s) => s + 1), 1000);
    onCleanup(() => clearInterval(i));
  });
  createEffect(() => {
    const r = p.remoto;
    if (telaRemota && r) telaRemota.srcObject = r;
    if (somRemoto && r) somRemoto.srcObject = r;
    if (telaLocal && p.local) telaLocal.srcObject = p.local;
  });

  const relogio = () => `${Math.floor(segundos() / 60)}:${String(segundos() % 60).padStart(2, "0")}`;
  const comVideo = () => p.lig.video && p.fase !== "tocando";
  const tipo = () => (p.lig.video ? "vídeo" : "voz");

  return (
    <div class={"chamada" + (comVideo() ? " com-video" : "")} role="dialog" aria-label={`Chamada com ${p.nome}`} data-fase={p.fase}>
      <Show when={comVideo()}>
        <video class="tela-remota" ref={telaRemota} autoplay playsinline />
        <video class="tela-local" ref={telaLocal} autoplay playsinline muted />
      </Show>
      <Show when={!comVideo()}><audio ref={somRemoto} autoplay /></Show>
      <div class="info-chamada">
        <Show when={!comVideo() || p.fase !== "em-curso"}>
          <span class="avatar-grande" style={{ background: corDe(p.lig.outro) }}>{iniciais(p.nome)}</span>
        </Show>
        <h2>{p.nome}</h2>
        <p class="estado-chamada">
          {p.fase === "tocando" ? `está ligando · ${tipo()}` : p.fase === "chamando" ? `Chamando… · ${tipo()}` : p.fase === "conectando" ? "Conectando…" : relogio()}
        </p>
      </div>
      <div class="controles-chamada">
        <Show when={p.fase === "tocando"} fallback={
          <>
            <button class={"redondo" + (mudo() ? " desligado" : "")} aria-pressed={mudo()} aria-label={mudo() ? "Ligar microfone" : "Desligar microfone"} title="Microfone"
              onClick={() => { setMudo(!mudo()); p.lig.mudo(mudo()); }}>{mudo() ? "🔇" : "🎤"}</button>
            <Show when={p.lig.video}>
              <button class={"redondo" + (!camera() ? " desligado" : "")} aria-pressed={!camera()} aria-label={camera() ? "Desligar câmera" : "Ligar câmera"} title="Câmera"
                onClick={() => { setCamera(!camera()); p.lig.camera(camera()); }}>{camera() ? "📷" : "🚫"}</button>
            </Show>
            <button class="redondo vermelho" aria-label="Desligar" title="Desligar" onClick={() => void p.lig.desligar()}>✕</button>
          </>
        }>
          <button class="redondo verde" aria-label="Atender" title="Atender" onClick={() => void p.lig.atender()}>{p.lig.video ? "🎥" : "📞"}</button>
          <Show when={p.lig.video}><button class="redondo" aria-label="Atender só com voz" title="Atender só com voz" onClick={() => void p.lig.atender(false)}>📞</button></Show>
          <button class="redondo vermelho" aria-label="Recusar" title="Recusar" onClick={() => void p.lig.recusar()}>✕</button>
        </Show>
      </div>
    </div>
  );
}