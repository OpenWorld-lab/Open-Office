-- Open Mail (specs/016). A senha não fica aqui: vai para o cofre do sistema.
CREATE TABLE mail_contas (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL,
  usuario TEXT NOT NULL,
  imap_host TEXT NOT NULL,
  imap_porta INTEGER NOT NULL,
  imap_seguranca TEXT NOT NULL DEFAULT 'tls',
  smtp_host TEXT NOT NULL,
  smtp_porta INTEGER NOT NULL,
  smtp_seguranca TEXT NOT NULL DEFAULT 'tls',
  assinatura TEXT NOT NULL DEFAULT '',
  criado INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE mail_pastas (
  id INTEGER PRIMARY KEY,
  conta INTEGER NOT NULL REFERENCES mail_contas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  papel TEXT,
  uidvalidity INTEGER,
  nao_lidas INTEGER NOT NULL DEFAULT 0,
  UNIQUE (conta, nome)
);

CREATE TABLE mail_msgs (
  id INTEGER PRIMARY KEY,
  pasta INTEGER NOT NULL REFERENCES mail_pastas(id) ON DELETE CASCADE,
  uid INTEGER NOT NULL,
  message_id TEXT,
  referencias TEXT NOT NULL DEFAULT '',
  de TEXT NOT NULL DEFAULT '',
  para TEXT NOT NULL DEFAULT '',
  cc TEXT NOT NULL DEFAULT '',
  responder_para TEXT NOT NULL DEFAULT '',
  assunto TEXT NOT NULL DEFAULT '',
  data INTEGER NOT NULL DEFAULT 0,
  lida INTEGER NOT NULL DEFAULT 0,
  estrela INTEGER NOT NULL DEFAULT 0,
  respondida INTEGER NOT NULL DEFAULT 0,
  anexo INTEGER NOT NULL DEFAULT 0,
  tamanho INTEGER NOT NULL DEFAULT 0,
  bruto BLOB,
  UNIQUE (pasta, uid)
);

CREATE INDEX mail_msgs_por_data ON mail_msgs (pasta, data DESC);