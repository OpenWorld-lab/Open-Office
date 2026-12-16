import { Show, createSignal, onCleanup, onMount } from "solid-js";
import { emit, listen } from "@tauri-apps/api/event";
import { Palco, type Estado } from "./Apresentar";
import type { Apresentacao } from "./modelo";

/** Janela da plateia (outro monitor): só mostra o que o apresentador manda. */
export default function Plateia() {
  const [a, setA] = createSignal<Apresentacao | null>(null);
  const [estado, setEstado] = createSignal<Estado>({ indice: 0, passo: 0, preto: false, fim: false });
  const [tela, setTela] = createSignal({ w: window.innerWidth, h: window.innerHeight });
  onMount(async () => {
    const r = () => setTela({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", r);
    const teclar = (e: KeyboardEvent) => { e.preventDefault(); emit("slides-tecla", e.key); };
    window.addEventListener("keydown", teclar);
    const p1 = await listen<Apresentacao>("slides-apresentacao", (e) => setA(e.payload));
    const p2 = await listen<Estado>("slides-estado", (e) => setEstado(e.payload));
    emit("slides-pedir", null);
    onCleanup(() => { p1(); p2(); window.removeEventListener("resize", r); window.removeEventListener("keydown", teclar); });
  });
  return (
    <div class="apresentando">
      <Show when={a()}>{(ap) => <Palco apresentacao={ap()} estado={estado()} largura={tela().w} altura={tela().h} aoClicar={() => emit("slides-tecla", "ArrowRight")} />}</Show>
    </div>
  );
}