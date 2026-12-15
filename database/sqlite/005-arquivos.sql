-- 005: arquivos recentes dos apps que trabalham com arquivos (open-word)
CREATE TABLE arquivos_recentes (
  caminho TEXT PRIMARY KEY, app TEXT NOT NULL, titulo TEXT NOT NULL, aberto_em INTEGER NOT NULL
);
CREATE INDEX arquivos_recentes_app ON arquivos_recentes(app, aberto_em);