import { chamar } from "../api";

export type Eu = { usuario: string; servidor: string };
export type Sala = {
  id: string; nome: string; topico: string | null; direta: boolean; convite: boolean; convidou: string | null;
  nao_lidas: number; criptografada: boolean; membros: number; recente: number;
};
export type Arquivo = { nome: string; tamanho: number | null; tipo: string | null; fonte: string };
export type Msg = {
  id: string; autor: string; nome_autor: string; ts: number;
  tipo: "texto" | "aviso" | "imagem" | "arquivo" | "evento" | "fechada";
  texto: string; arquivo: Arquivo | null; minha: boolean;
};
export type Pagina = { msgs: Msg[]; antes: string | null };

export const teamsApi = {
  estado: () => chamar<Eu | null>("teams_estado", {}, null),
  entrar: (servidor: string, usuario: string, senha: string) => chamar<Eu>("teams_entrar", { servidor, usuario, senha }, { usuario, servidor }),
  sair: () => chamar<void>("teams_sair", {}, undefined),
  recuperar: (chave: string) => chamar<void>("teams_recuperar", { chave }, undefined),
  salas: () => chamar<Sala[]>("teams_salas", {}, []),
  mensagens: (sala: string, antes: string | null = null) => chamar<Pagina>("teams_mensagens", { sala, antes }, { msgs: [], antes: null }),
  enviar: (sala: string, texto: string) => chamar<string>("teams_enviar", { sala, texto }, ""),
  enviarArquivo: (sala: string, caminho: string) => chamar<void>("teams_enviar_arquivo", { sala, caminho }, undefined),
  imagem: (fonte: string, tipo: string | null) => chamar<string>("teams_imagem", { fonte, tipo }, ""),
  salvarArquivo: (fonte: string, caminho: string) => chamar<void>("teams_salvar_arquivo", { fonte, caminho }, undefined),
  criarSala: (nome: string, topico: string, convidar: string[]) => chamar<string>("teams_criar_sala", { nome, topico, convidar }, ""),
  conversa: (usuario: string) => chamar<string>("teams_conversa", { usuario }, ""),
  entrarEm: (sala: string) => chamar<string>("teams_entrar_em", { sala }, ""),
  sairDaSala: (sala: string) => chamar<void>("teams_sair_da_sala", { sala }, undefined),
  convidar: (sala: string, usuario: string) => chamar<void>("teams_convidar", { sala, usuario }, undefined),
  lida: (sala: string, evento: string) => chamar<void>("teams_lida", { sala, evento }, undefined),
  sinalizar: (sala: string, tipo: string, conteudo: Record<string, unknown>) => chamar<void>("teams_sinalizar", { sala, tipo, conteudo }, undefined),
  turn: () => chamar<{ uris: string[]; usuario: string; senha: string }>("teams_turn", {}, { uris: [], usuario: "", senha: "" }),
  abrirLink: (url: string) => chamar<void>("abrir_link", { url }, undefined),
};