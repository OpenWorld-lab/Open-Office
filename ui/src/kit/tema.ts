export type Tema = "sistema" | "escuro" | "claro";
export const TEMAS: { valor: Tema; nome: string }[] = [
  { valor: "escuro", nome: "Escuro" },
  { valor: "claro", nome: "Claro" },
  { valor: "sistema", nome: "Igual ao sistema" },
];

export function eTema(v: unknown): v is Tema {
  return v === "sistema" || v === "escuro" || v === "claro";
}

/** Resolve o tema que vale de verdade: "sistema" segue o que o computador usa. */
export function temaEfetivo(tema: Tema, sistemaEscuro: boolean): "dark" | "light" {
  if (tema === "escuro") return "dark";
  if (tema === "claro") return "light";
  return sistemaEscuro ? "dark" : "light";
}

let atual: Tema = "escuro";
let mq: MediaQueryList | undefined;
const pinta = () => document.documentElement.setAttribute("data-theme", temaEfetivo(atual, !!mq?.matches));

/** Escuro é o padrão do Open World; claro e "igual ao sistema" são opcionais. Aplica o tema agora e, se for "sistema", acompanha quando o computador mudar. */
export function aplicarTema(tema: Tema = "escuro") {
  atual = tema;
  if (!mq) {
    mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", pinta);
  }
  pinta();
}