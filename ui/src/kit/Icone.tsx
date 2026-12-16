const CAMINHOS = {
  mais: "M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z",
  tabela: "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm1 2v3h4V5zm6 0v3h8V5zM5 10v4h4v-4zm6 0v4h8v-4zm-6 6v3h4v-3zm6 0v3h8v-3z",
  alfinete: "M14.5 2.5 21.5 9.5 19.4 10.9 16.5 13.8 16 18 14.6 19.4 10.4 15.2 5 20.6 3.4 19 8.8 13.6 4.6 9.4 6 8l4.2-.5 2.9-2.9z",
  pasta: "M3 6a2 2 0 0 1 2-2h4.2l2 2H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  etiqueta: "M3 4a1 1 0 0 1 1-1h7.6a1 1 0 0 1 .7.3l8.4 8.4a1 1 0 0 1 0 1.4l-7.6 7.6a1 1 0 0 1-1.4 0L3.3 12.3a1 1 0 0 1-.3-.7zm4.5 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  relogio: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 3v4.6l3.4 2-1 1.7L11 12.7V7z",
  exportar: "M11 3h2v9.2l3.3-3.3 1.4 1.4L12 16l-5.7-5.7 1.4-1.4 3.3 3.3zM4 18h16v2H4z",
  importar: "M11 16V6.8L7.7 10.1 6.3 8.7 12 3l5.7 5.7-1.4 1.4L13 6.8V16zM4 18h16v2H4z",
  lixeira: "M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z",
  lapis: "M4 17.2V20h2.8l9.6-9.6-2.8-2.8zM18.7 8.1a1 1 0 0 0 0-1.4l-1.4-1.4a1 1 0 0 0-1.4 0l-1.2 1.2 2.8 2.8z",
  notas: "M5 3h10l4 4v14H5zm2 6v2h10V9zm0 4v2h10v-2zm0 4v2h7v-2z",
  fechar: "M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
  sino: "M12 22a2.5 2.5 0 0 0 2.4-2h-4.8a2.5 2.5 0 0 0 2.4 2zm7-6V11a7 7 0 0 0-5.5-6.8V3.5a1.5 1.5 0 0 0-3 0v.7A7 7 0 0 0 5 11v5l-2 2v1h18v-1z",
  repetir: "M7 7h10v3l4-4-4-4v3H5v6h2zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2z",
  lista: "M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 17h2v2H4zm4 0h12v2H8z",
  quadro: "M3 4h5v16H3zm6.5 0h5v10h-5zM16 4h5v13h-5z",
  hoje: "M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v10h14V9zm2 2h4v4H7z",
  bandeira: "M5 3h2v1h11l-2 4.5L18 13H7v8H5z",
  check: "M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z",
  voltar: "M12.5 3a9 9 0 1 1-8.3 12.5l1.8-.8A7 7 0 1 0 7.1 8H10v2H3.5V3.5h2v3A9 9 0 0 1 12.5 3z",
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

export default function Icone(props: { nome: NomeIcone; tamanho?: number }) {
  const t = () => props.tamanho ?? 18;
  return (
    <svg viewBox="0 0 24 24" width={t()} height={t()} aria-hidden="true">
      <path fill="currentColor" d={CAMINHOS[props.nome]} />
    </svg>
  );
}