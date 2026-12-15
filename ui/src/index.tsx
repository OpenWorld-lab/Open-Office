import { render } from "solid-js/web";
import "./kit/tokens.css";
import "./kit/base.css";
import { aplicarTema } from "./kit/tema";
import Launcher from "./launcher/Launcher";

aplicarTema();
render(() => <Launcher />, document.getElementById("app")!);