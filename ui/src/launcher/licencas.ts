// Projetos de código aberto que o Open Office usa, com a licença de cada um.
// Conferido a partir do package.json e do Cargo.toml; mantenha em dia ao trocar dependências.
export type Credito = { nome: string; uso: string; licenca: string; link: string };

export const CREDITOS: Credito[] = [
  { nome: "Tauri", uso: "janelas do app, bandeja, diálogos, avisos e atualização", licenca: "MIT ou Apache 2.0", link: "https://github.com/tauri-apps/tauri" },
  { nome: "SolidJS", uso: "a interface", licenca: "MIT", link: "https://github.com/solidjs/solid" },
  { nome: "CodeMirror e Lezer", uso: "editor de Markdown do Open Notes", licenca: "MIT", link: "https://codemirror.net" },
  { nome: "markdown-it", uso: "Markdown formatado", licenca: "MIT", link: "https://github.com/markdown-it/markdown-it" },
  { nome: "Tiptap e ProseMirror", uso: "editor de texto do Open Word", licenca: "MIT", link: "https://github.com/ueberdosis/tiptap" },
  { nome: "docx", uso: "salvar .docx", licenca: "MIT", link: "https://github.com/dolanmiu/docx" },
  { nome: "Mammoth", uso: "abrir .docx", licenca: "BSD 2-Clause", link: "https://github.com/mwilliamson/mammoth.js" },
  { nome: "pdfmake", uso: "exportar PDF", licenca: "MIT", link: "https://github.com/bpampuch/pdfmake" },
  { nome: "Chart.js", uso: "gráficos do Open Excel", licenca: "MIT", link: "https://github.com/chartjs/Chart.js" },
  { nome: "PptxGenJS", uso: "salvar .pptx", licenca: "MIT", link: "https://github.com/gitbrent/PptxGenJS" },
  { nome: "JSZip", uso: "abrir arquivos .docx, .xlsx e .pptx", licenca: "MIT", link: "https://github.com/Stuk/jszip" },
  { nome: "Roboto, Roboto Mono e Roboto Serif", uso: "fontes dos documentos", licenca: "SIL Open Font License 1.1", link: "https://github.com/googlefonts/roboto-flex" },
  { nome: "rusqlite e SQLite", uso: "o banco onde ficam seus dados", licenca: "MIT; SQLite em domínio público", link: "https://github.com/rusqlite/rusqlite" },
  { nome: "umya-spreadsheet e rust_xlsxwriter", uso: "abrir e salvar .xlsx", licenca: "MIT; MIT ou Apache 2.0", link: "https://github.com/MathNya/umya-spreadsheet" },
  { nome: "zip", uso: "arquivos compactados", licenca: "MIT", link: "https://github.com/zip-rs/zip2" },
  { nome: "rrule e chrono", uso: "eventos que se repetem e fusos horários", licenca: "MIT ou Apache 2.0", link: "https://github.com/fmeringdal/rust-rrule" },
  { nome: "imap, lettre e mail-parser", uso: "receber, enviar e ler e-mails", licenca: "MIT; MIT ou Apache 2.0", link: "https://github.com/lettre/lettre" },
  { nome: "keyring", uso: "guardar senhas no cofre do sistema", licenca: "MIT ou Apache 2.0", link: "https://github.com/hwchen/keyring-rs" },
  { nome: "Matrix Rust SDK", uso: "conversas, cifragem e chamadas do Open Teams", licenca: "Apache 2.0", link: "https://github.com/matrix-org/matrix-rust-sdk" },
  { nome: "Tokio", uso: "tarefas em segundo plano", licenca: "MIT", link: "https://github.com/tokio-rs/tokio" },
  { nome: "rustls e webpki-roots", uso: "conexões seguras (TLS)", licenca: "Apache 2.0, ISC ou MIT; CDLA Permissive 2.0", link: "https://github.com/rustls/rustls" },
  { nome: "ureq", uso: "baixar calendários por link", licenca: "MIT ou Apache 2.0", link: "https://github.com/algesten/ureq" },
  { nome: "serde e serde_json", uso: "ler e gravar dados", licenca: "MIT ou Apache 2.0", link: "https://github.com/serde-rs/serde" },
  { nome: "RustCrypto sha2, base64, getrandom, mime", uso: "utilidades", licenca: "MIT ou Apache 2.0", link: "https://github.com/RustCrypto/hashes" },
];