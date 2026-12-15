const DIA = 24 * 60 * 60 * 1000;
const dois = (n: number) => String(n).padStart(2, "0");

export function inicioDoDia(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Valor para <input type="date"> e de volta (meia-noite local). */
export function paraData(ms: number | null): string {
  if (ms === null) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}
export function paraHora(ms: number | null): string {
  if (ms === null) return "";
  const d = new Date(ms);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
}
/** Junta data e hora (opcional) num instante local. */
export function deDataHora(data: string, hora: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!m) return null;
  const h = /^(\d{2}):(\d{2})$/.exec(hora);
  return new Date(+m[1], +m[2] - 1, +m[3], h ? +h[1] : 0, h ? +h[2] : 0).getTime();
}

export type Situacao = "atrasada" | "hoje" | "futura";

/** "Hoje", "Amanhã 14:00", "Ontem", "seg, 22/12"… e se está atrasada. */
export function textoDoPrazo(prazo: number, comHora: boolean, agora = Date.now()): { texto: string; situacao: Situacao } {
  const hoje = inicioDoDia(agora);
  const dia = inicioDoDia(prazo);
  const dias = Math.round((dia - hoje) / DIA);
  const hora = comHora ? ` ${paraHora(prazo)}` : "";
  let texto: string;
  if (dias === 0) texto = "Hoje";
  else if (dias === 1) texto = "Amanhã";
  else if (dias === -1) texto = "Ontem";
  else if (dias > 1 && dias < 7) texto = new Date(prazo).toLocaleDateString("pt-BR", { weekday: "long" });
  else {
    const d = new Date(prazo);
    texto = `${dois(d.getDate())}/${dois(d.getMonth() + 1)}` + (d.getFullYear() !== new Date(agora).getFullYear() ? `/${d.getFullYear()}` : "");
  }
  const atrasada = comHora ? prazo < agora : dia < hoje;
  const situacao: Situacao = atrasada ? "atrasada" : dias === 0 ? "hoje" : "futura";
  return { texto: texto.charAt(0).toUpperCase() + texto.slice(1) + hora, situacao };
}

export const REPETICOES: { valor: string; nome: string }[] = [
  { valor: "", nome: "Não repete" },
  { valor: "diaria", nome: "Todo dia" },
  { valor: "semanal", nome: "Toda semana" },
  { valor: "mensal", nome: "Todo mês" },
  { valor: "dias", nome: "A cada N dias" },
];

export function textoDaRepeticao(r: string | null): string {
  if (!r) return "";
  const n = /^dias:(\d+)$/.exec(r);
  if (n) return +n[1] === 1 ? "Todo dia" : `A cada ${n[1]} dias`;
  return REPETICOES.find((x) => x.valor === r)?.nome ?? "";
}

export const PRIORIDADES = ["Nenhuma", "Baixa", "Média", "Alta"];

/** Move o item `de` para a posição `para` (lista nova). */
export function mover<T>(lista: T[], de: number, para: number): T[] {
  const nova = [...lista];
  const [item] = nova.splice(de, 1);
  nova.splice(para, 0, item);
  return nova;
}