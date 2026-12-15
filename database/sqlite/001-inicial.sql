-- 001: esquema inicial (open-notes, open-tasks, recentes, busca)
-- A versao (PRAGMA user_version) e gravada pelo app depois de cada migration.
CREATE TABLE pastas (
  id INTEGER PRIMARY KEY, pai_id INTEGER REFERENCES pastas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, ordem INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE notas (
  id INTEGER PRIMARY KEY, pasta_id INTEGER REFERENCES pastas(id) ON DELETE SET NULL,
  titulo TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '',
  fixada INTEGER NOT NULL DEFAULT 0, criada_em INTEGER NOT NULL, alterada_em INTEGER NOT NULL,
  apagada_em INTEGER
);
CREATE TABLE notas_versoes (
  id INTEGER PRIMARY KEY, nota_id INTEGER NOT NULL REFERENCES notas(id) ON DELETE CASCADE,
  texto TEXT NOT NULL, criada_em INTEGER NOT NULL
);
CREATE TABLE etiquetas (id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE);
CREATE TABLE notas_etiquetas (
  nota_id INTEGER NOT NULL REFERENCES notas(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiquetas(id) ON DELETE CASCADE,
  PRIMARY KEY (nota_id, etiqueta_id)
);
CREATE TABLE listas (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, ordem INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE colunas (
  id INTEGER PRIMARY KEY, lista_id INTEGER NOT NULL REFERENCES listas(id) ON DELETE CASCADE,
  nome TEXT NOT NULL, ordem INTEGER NOT NULL
);
CREATE TABLE tarefas (
  id INTEGER PRIMARY KEY, lista_id INTEGER NOT NULL REFERENCES listas(id) ON DELETE CASCADE,
  coluna_id INTEGER REFERENCES colunas(id) ON DELETE SET NULL,
  pai_id INTEGER REFERENCES tarefas(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL, notas TEXT NOT NULL DEFAULT '',
  prazo INTEGER, lembrete INTEGER, repeticao TEXT,
  prioridade INTEGER NOT NULL DEFAULT 0, feita INTEGER NOT NULL DEFAULT 0,
  ordem INTEGER NOT NULL DEFAULT 0, criada_em INTEGER NOT NULL, alterada_em INTEGER NOT NULL
);
CREATE TABLE tarefas_etiquetas (
  tarefa_id INTEGER NOT NULL REFERENCES tarefas(id) ON DELETE CASCADE,
  etiqueta_id INTEGER NOT NULL REFERENCES etiquetas(id) ON DELETE CASCADE,
  PRIMARY KEY (tarefa_id, etiqueta_id)
);
CREATE TABLE recentes (
  app TEXT NOT NULL, item_id INTEGER NOT NULL, aberto_em INTEGER NOT NULL,
  PRIMARY KEY (app, item_id)
);
CREATE VIRTUAL TABLE busca USING fts5(app, item_id UNINDEXED, titulo, texto, tokenize='unicode61 remove_diacritics 2');
CREATE INDEX tarefas_prazo ON tarefas(prazo) WHERE feita = 0;
CREATE INDEX tarefas_lembrete ON tarefas(lembrete) WHERE feita = 0;
PRAGMA user_version = 1;