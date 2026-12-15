const MIN = 60_000;
const HORA = 60 * MIN;

/** "agora mesmo", "há 5 min", "há 3 h", "ontem", "há 4 dias" ou a data. */
export function quandoFoi(ms: number, agora: number = Date.now()): string {
  const d = agora - ms;
  if (d < MIN) return "agora mesmo";
  if (d < HORA) return `há ${Math.floor(d / MIN)} min`;
  const hoje = new Date(agora);
  hoje.setHours(0, 0, 0, 0);
  const dia = new Date(ms);
  dia.setHours(0, 0, 0, 0);
  const dias = Math.round((hoje.getTime() - dia.getTime()) / (24 * HORA));
  if (dias === 0) return `há ${Math.floor(d / HORA)} h`;
  if (dias === 1) return "ontem";
  if (dias < 7) return `há ${dias} dias`;
  return new Date(ms).toLocaleDateString("pt-BR");
}