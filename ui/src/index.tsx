import { render } from "solid-js/web";
import "./kit/tokens.css";
import "./kit/base.css";
import { aplicarTema, eTema } from "./kit/tema";
import { api, dentroDoApp } from "./api";
import Launcher from "./launcher/Launcher";

aplicarTema();
api.configLer("tema").then((t) => eTema(t) && aplicarTema(t)).catch(() => {});
// Outra janela trocou o tema: segue junto.
window.addEventListener("storage", (e) => e.key === "tema" && eTema(e.newValue) && aplicarTema(e.newValue));

// Os dados foram trocados por um backup: todas as janelas recarregam.
if (dentroDoApp) import("@tauri-apps/api/event").then(({ listen }) => listen("dados-restaurados", () => location.reload()));

const params = new URLSearchParams(location.search);
const item = Number(params.get("item")) || null;
const raiz = document.getElementById("app")!;
if (params.get("app") === "open-notes") {
  document.title = "Open Notes";
  // Carrega o editor só na janela do Notes; o launcher abre mais rápido.
  import("./notes/Notes").then(({ default: Notes }) => render(() => <Notes itemInicial={item} />, raiz));
} else if (params.get("app") === "open-tasks") {
  document.title = "Open Tasks";
  import("./tasks/Tasks").then(({ default: Tasks }) => render(() => <Tasks tipo={params.get("tipo")} item={item} />, raiz));
} else if (params.get("app") === "open-calendar") {
  document.title = "Open Calendar";
  import("./calendar/Calendar").then(({ default: Calendar }) => render(() => <Calendar tipo={params.get("tipo")} item={item} />, raiz));
} else if (params.get("app") === "open-slides" && params.get("plateia")) {
  document.title = "Open Slides — apresentação";
  import("./slides/Plateia").then(({ default: Plateia }) => render(() => <Plateia />, raiz));
} else if (params.get("app") === "open-slides") {
  document.title = "Open Slides";
  import("./slides/Slides").then(({ default: Slides }) => render(() => <Slides caminho={params.get("caminho")} />, raiz));
} else if (params.get("app") === "open-excel") {
  document.title = "Open Excel";
  import("./excel/Excel").then(({ default: Excel }) => render(() => <Excel caminho={params.get("caminho")} />, raiz));
} else if (params.get("app") === "open-word") {
  document.title = "Open Word";
  import("./word/Word").then(({ default: Word }) => render(() => <Word caminho={params.get("caminho")} />, raiz));
} else if (params.get("app") === "open-teams") {
  document.title = "Open Teams";
  import("./teams/Teams").then(({ default: Teams }) => render(() => <Teams />, raiz));
} else if (params.get("app") === "open-mail") {
  document.title = "Open Mail";
  import("./mail/Mail").then(({ default: Mail }) => render(() => <Mail />, raiz));
} else if (params.get("app") === "lembretes") {
  document.title = "Lembretes";
  import("./tasks/Lembretes").then(({ default: Lembretes }) => render(() => <Lembretes />, raiz));
} else {
  render(() => <Launcher />, raiz);
}