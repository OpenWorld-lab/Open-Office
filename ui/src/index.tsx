import { render } from "solid-js/web";
import "./kit/tokens.css";
import "./kit/base.css";
import { aplicarTema, eTema } from "./kit/tema";
import { api } from "./api";
import Launcher from "./launcher/Launcher";

aplicarTema();
api.configLer("tema").then((t) => eTema(t) && aplicarTema(t)).catch(() => {});
render(() => <Launcher />, document.getElementById("app")!);