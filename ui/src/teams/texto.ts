import type { Msg } from "./api";

/** "@ana.souza:x.org" ou "Ana Souza" → "AS" */
export function iniciais(nome: string): string {
  const limpo = nome.replace(/^@/, "").split(":")[0];
  const partes = limpo.split(/[\s._-]+/).filter(Boolean);
  const r = partes.length > 1 ? partes[0][0] + partes[partes.length - 1][0] : limpo.slice(0, 2);
  return r.toUpperCase();
}

/** Cor estável por pessoa (matiz a partir do endereço). */
export function corDe(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}

/** Separa a lista em uma lista por endereço: "a, b; c" → ["a","b","c"] */
export function enderecos(t: string): string[] {
  return t.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
}

export function hora(ts: number): string {
  return new Date(ts).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function dia(ts: number, hoje = new Date()): string {
  const d = new Date(ts);
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  const esse = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dif = Math.round((base - esse) / 86400000);
  if (dif === 0) return "Hoje";
  if (dif === 1) return "Ontem";
  return d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: d.getFullYear() === hoje.getFullYear() ? undefined : "numeric" });
}

export type Linha = { msg: Msg; novoDia: string | null; continua: boolean };

/** Marca onde começa um dia e quando a mensagem continua a anterior (mesma pessoa, até 5 min). */
export function agrupar(msgs: Msg[], hoje = new Date()): Linha[] {
  const r: Linha[] = [];
  let ant: Msg | null = null;
  for (const m of msgs) {
    const d = dia(m.ts, hoje);
    const novoDia = !ant || dia(ant.ts, hoje) !== d ? d : null;
    const continua = !!ant && !novoDia && ant.autor === m.autor && ant.tipo !== "evento" && m.tipo !== "evento" && m.ts - ant.ts < 5 * 60 * 1000;
    r.push({ msg: m, novoDia, continua });
    ant = m;
  }
  return r;
}

/** Junta a página nova com o que já estava na tela, sem repetir, em ordem de tempo. */
export function juntar(atuais: Msg[], novas: Msg[]): Msg[] {
  const ids = new Set(novas.map((m) => m.id));
  return [...atuais.filter((m) => !ids.has(m.id)), ...novas].sort((a, b) => a.ts - b.ts);
}

export function tamanho(b: number | null): string {
  if (b == null) return "";
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}