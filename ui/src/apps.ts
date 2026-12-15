export type App = {
  id: string;
  nome: string;
  descricao: string;
  /** true quando o app já pode ser aberto nesta versão */
  pronto: boolean;
};

/** Os apps do Open Office, na ordem em que aparecem no launcher (specs/001). */
export const APPS: App[] = [
  { id: "open-notes", nome: "Open Notes", descricao: "Anotações", pronto: false },
  { id: "open-tasks", nome: "Open Tasks", descricao: "Tarefas e Kanban", pronto: false },
  { id: "open-word", nome: "Open Word", descricao: "Textos", pronto: false },
  { id: "open-excel", nome: "Open Excel", descricao: "Planilhas", pronto: false },
  { id: "open-slides", nome: "Open Slides", descricao: "Apresentações", pronto: false },
  { id: "open-calendar", nome: "Open Calendar", descricao: "Agenda", pronto: false },
  { id: "open-mail", nome: "Open Mail", descricao: "E-mail", pronto: false },
  { id: "open-teams", nome: "Open Teams", descricao: "Conversas", pronto: false },
];

export function appPorId(id: string): App | undefined {
  return APPS.find((a) => a.id === id);
}

const icones = import.meta.glob("../../brand/icons/*.png", { eager: true, query: "?url", import: "default" }) as Record<string, string>;

export function icone(id: string): string | undefined {
  return icones[`../../brand/icons/${id}.png`];
}