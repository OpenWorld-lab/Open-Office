export type Tema = "sistema" | "escuro" | "claro";

/** Resolve o tema que vale de verdade: "sistema" segue o que o computador usa. */
export function temaEfetivo(tema: Tema, sistemaEscuro: boolean): "dark" | "light" {
  if (tema === "escuro") return "dark";
  if (tema === "claro") return "light";
  return sistemaEscuro ? "dark" : "light";
}

export function aplicarTema(tema: Tema = "sistema") {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const pinta = () => document.documentElement.setAttribute("data-theme", temaEfetivo(tema, mq.matches));
  pinta();
  mq.addEventListener("change", pinta);
}