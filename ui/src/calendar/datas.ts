export const MIN = 60_000;
export const HORA = 60 * MIN;
export const DIA = 24 * HORA;

const dois = (n: number) => String(n).padStart(2, "0");

export function inicioDoDia(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
/** Soma dias no calendário (não em ms), para não errar no horário de verão. */
export function somarDias(ms: number, n: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()).getTime();
}
export function somarMeses(ms: number, n: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}
/** A semana começa no domingo. */
export function inicioDaSemana(ms: number): number {
  const d = new Date(inicioDoDia(ms));
  return somarDias(d.getTime(), -d.getDay());
}
export function mesmoDia(a: number, b: number): boolean {
  return inicioDoDia(a) === inicioDoDia(b);
}

/** As 6 semanas (42 dias) que aparecem na tela do mês. */
export function gradeDoMes(ms: number): number[] {
  const d = new Date(ms);
  const primeiro = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const ini = inicioDaSemana(primeiro);
  return Array.from({ length: 42 }, (_, i) => somarDias(ini, i));
}

export type Visao = "mes" | "semana" | "dia";

export function intervalo(visao: Visao, foco: number): [number, number] {
  if (visao === "dia") return [inicioDoDia(foco), somarDias(inicioDoDia(foco), 1)];
  if (visao === "semana") return [inicioDaSemana(foco), somarDias(inicioDaSemana(foco), 7)];
  const g = gradeDoMes(foco);
  return [g[0], somarDias(g[41], 1)];
}

export function andar(visao: Visao, foco: number, passo: number): number {
  if (visao === "mes") return somarMeses(foco, passo);
  return somarDias(foco, passo * (visao === "semana" ? 7 : 1));
}

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", o);
export const hora = (ms: number) => fmt({ hour: "2-digit", minute: "2-digit" }).format(ms);

export function tituloDoPeriodo(visao: Visao, foco: number): string {
  if (visao === "mes") {
    const t = fmt({ month: "long", year: "numeric" }).format(foco);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (visao === "dia") {
    const t = fmt({ weekday: "long", day: "numeric", month: "long" }).format(foco);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const [de] = intervalo("semana", foco);
  const ate = somarDias(de, 6);
  const a = new Date(de), b = new Date(ate);
  const mes = (x: Date) => fmt({ month: "short" }).format(x).replace(".", "");
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} de ${mes(b)} de ${b.getFullYear()}`;
  return `${a.getDate()} de ${mes(a)} – ${b.getDate()} de ${mes(b)} de ${b.getFullYear()}`;
}

/** Valores para <input type="date"> e <input type="time">. */
export const paraData = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`; };
export const paraHora = (ms: number) => { const d = new Date(ms); return `${dois(d.getHours())}:${dois(d.getMinutes())}`; };
export function juntar(data: string, horaTxt: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!m) return null;
  const h = /^(\d{2}):(\d{2})$/.exec(horaTxt);
  return new Date(+m[1], +m[2] - 1, +m[3], h ? +h[1] : 0, h ? +h[2] : 0).getTime();
}

/** Arredonda para o múltiplo de `passo` minutos mais perto. */
export function arredondar(ms: number, passo = 15): number {
  const p = passo * MIN;
  const base = inicioDoDia(ms);
  return base + Math.round((ms - base) / p) * p;
}

/** Encaixa eventos que se sobrepõem lado a lado: coluna de cada um e quantas colunas o grupo tem. */
export function encaixar<T extends { inicio: number; fim: number }>(itens: T[]): { item: T; coluna: number; colunas: number }[] {
  const ord = [...itens].sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const saida: { item: T; coluna: number; colunas: number }[] = [];
  let grupo: { item: T; coluna: number; colunas: number }[] = [];
  let fimDoGrupo = -Infinity;
  const fechar = () => { const n = Math.max(1, ...grupo.map((g) => g.coluna + 1)); grupo.forEach((g) => (g.colunas = n)); saida.push(...grupo); grupo = []; };
  for (const it of ord) {
    const fim = Math.max(it.fim, it.inicio + 15 * MIN);
    if (it.inicio >= fimDoGrupo && grupo.length) fechar();
    const ocupadas = new Set(grupo.filter((g) => Math.max(g.item.fim, g.item.inicio + 15 * MIN) > it.inicio).map((g) => g.coluna));
    let col = 0;
    while (ocupadas.has(col)) col++;
    grupo.push({ item: it, coluna: col, colunas: 1 });
    fimDoGrupo = Math.max(fimDoGrupo, fim);
  }
  if (grupo.length) fechar();
  return saida;
}

// ---------- repetição (RRULE) ----------

export type Freq = "nao" | "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Repeticao = { freq: Freq; intervalo: number; dias: string[]; fim: "nunca" | "data" | "vezes"; ate: string; vezes: number };
export const DIAS_RRULE = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const DIAS_CURTOS = ["D", "S", "T", "Q", "Q", "S", "S"];

export function lerRegra(regra: string | null, inicio: number): Repeticao {
  const padrao: Repeticao = { freq: "nao", intervalo: 1, dias: [DIAS_RRULE[new Date(inicio).getDay()]], fim: "nunca", ate: paraData(somarDias(inicio, 30)), vezes: 10 };
  if (!regra) return padrao;
  const p = Object.fromEntries(regra.split(";").map((x) => x.split("=") as [string, string]));
  const r: Repeticao = { ...padrao, freq: (p.FREQ as Freq) ?? "nao", intervalo: Number(p.INTERVAL ?? 1) || 1 };
  if (p.BYDAY) r.dias = p.BYDAY.split(",").filter((d: string) => DIAS_RRULE.includes(d));
  if (p.COUNT) { r.fim = "vezes"; r.vezes = Number(p.COUNT) || 1; }
  if (p.UNTIL) { r.fim = "data"; r.ate = `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`; }
  return r;
}

export function montarRegra(r: Repeticao): string | null {
  if (r.freq === "nao") return null;
  const partes = [`FREQ=${r.freq}`];
  if (r.intervalo > 1) partes.push(`INTERVAL=${Math.floor(r.intervalo)}`);
  if (r.freq === "WEEKLY" && r.dias.length) partes.push(`BYDAY=${DIAS_RRULE.filter((d) => r.dias.includes(d)).join(",")}`);
  if (r.fim === "vezes") partes.push(`COUNT=${Math.max(1, Math.floor(r.vezes))}`);
  if (r.fim === "data" && /^\d{4}-\d{2}-\d{2}$/.test(r.ate)) partes.push(`UNTIL=${r.ate.replace(/-/g, "")}T235959`);
  return partes.join(";");
}

export function textoDaRegra(regra: string | null, inicio: number): string {
  if (!regra) return "Não repete";
  const r = lerRegra(regra, inicio);
  const cada = (um: string, varios: string) => (r.intervalo > 1 ? `A cada ${r.intervalo} ${varios}` : um);
  const nomes = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  let t = { nao: "", DAILY: cada("Todo dia", "dias"), WEEKLY: cada("Toda semana", "semanas"), MONTHLY: cada("Todo mês", "meses"), YEARLY: cada("Todo ano", "anos") }[r.freq];
  if (r.freq === "WEEKLY" && r.dias.length) t += ` (${DIAS_RRULE.map((d, i) => (r.dias.includes(d) ? nomes[i] : "")).filter(Boolean).join(", ")})`;
  if (r.fim === "vezes") t += `, ${r.vezes} vezes`;
  if (r.fim === "data") t += `, até ${r.ate.split("-").reverse().join("/")}`;
  return t;
}