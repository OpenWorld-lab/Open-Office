export type Parte = { texto: string; destaque: boolean };

/** Separa o trecho da busca (termos entre \u0002 e \u0003) em partes, sem HTML. */
export function partesDoTrecho(trecho: string): Parte[] {
  const partes: Parte[] = [];
  for (const [i, pedaco] of trecho.split(/[\u0002\u0003]/).entries()) {
    if (pedaco) partes.push({ texto: pedaco, destaque: i % 2 === 1 });
  }
  return partes;
}

/** Agrupa achados por app, mantendo a ordem de relevância dentro de cada um. */
export function porApp<T extends { app: string }>(itens: T[]): [string, T[]][] {
  const grupos = new Map<string, T[]>();
  for (const it of itens) {
    const g = grupos.get(it.app);
    if (g) g.push(it);
    else grupos.set(it.app, [it]);
  }
  return [...grupos];
}