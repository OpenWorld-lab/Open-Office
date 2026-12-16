import { chamar } from "../api";

export type Seguranca = "tls" | "starttls" | "nenhuma";
export type Conta = {
  id: number;
  nome: string;
  email: string;
  usuario: string;
  imap_host: string;
  imap_porta: number;
  imap_seguranca: Seguranca;
  smtp_host: string;
  smtp_porta: number;
  smtp_seguranca: Seguranca;
  assinatura: string;
};
export type Papel = "entrada" | "enviados" | "rascunhos" | "lixeira" | "spam" | "arquivo";
export type Pasta = { id: number; conta: number; nome: string; titulo: string; papel: Papel | null; nao_lidas: number };
export type Resumo = { id: number; pasta: number; de: string; para: string; assunto: string; data: number; lida: boolean; estrela: boolean; respondida: boolean; anexo: boolean };
export type AnexoInfo = { indice: number; nome: string; tipo: string; tamanho: number };
export type Aberta = {
  id: number; conta: number; pasta: number; de: string; para: string; cc: string; responder_para: string;
  assunto: string; data: number; estrela: boolean; html: string | null; texto: string; anexos: AnexoInfo[];
};
export type Rascunho = { para: string; cc: string; cco: string; assunto: string; texto: string; anexos: string[]; responde_a: number | null };

export const mailApi = {
  contas: () => chamar<Conta[]>("mail_contas", {}, []),
  sugerir: (email: string) => chamar<Conta | null>("mail_sugerir", { email }, null),
  salvarConta: (conta: Conta, senha: string | null) => chamar<number>("mail_conta_salvar", { conta, senha }, 0),
  apagarConta: (id: number) => chamar<void>("mail_conta_apagar", { id }, undefined),
  pastas: (conta: number) => chamar<Pasta[]>("mail_pastas", { conta }, []),
  sincronizar: (conta: number, pasta: number | null) => chamar<number>("mail_sincronizar", { conta, pasta }, 0),
  lista: (pasta: number, busca: string, limite = 500) => chamar<Resumo[]>("mail_lista", { pasta, busca, limite }, []),
  abrir: (id: number) => chamar<Aberta | null>("mail_abrir", { id }, null),
  marcar: (ids: number[], campo: "lida" | "estrela", valor: boolean) => chamar<void>("mail_marcar", { ids, campo, valor }, undefined),
  mover: (ids: number[], destino: number | null) => chamar<void>("mail_mover", { ids, destino }, undefined),
  enviar: (conta: number, rascunho: Rascunho) => chamar<void>("mail_enviar", { conta, rascunho }, undefined),
  salvarAnexo: (id: number, indice: number, caminho: string) => chamar<void>("mail_salvar_anexo", { id, indice, caminho }, undefined),
  abrirLink: (url: string) => chamar<void>("abrir_link", { url }, undefined),
};