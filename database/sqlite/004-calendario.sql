-- 004: open-calendar (agendas, eventos, avisos dos lembretes)
-- url: agenda assinada por link (so leitura); atualizada_em/erro: ultima tentativa de baixar
CREATE TABLE agendas (
  id INTEGER PRIMARY KEY, nome TEXT NOT NULL, cor TEXT NOT NULL, visivel INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0, url TEXT, atualizada_em INTEGER, erro TEXT
);
-- inicio/fim em ms; dia inteiro: meia-noite local do primeiro dia e do dia depois do ultimo
-- regra: RRULE do iCalendar (sem DTSTART); excecoes: inicios (ms) separados por virgula
-- pai_id + ocorrencia: ocorrencia alterada de um evento que repete
CREATE TABLE eventos (
  id INTEGER PRIMARY KEY, agenda_id INTEGER NOT NULL REFERENCES agendas(id) ON DELETE CASCADE,
  uid TEXT NOT NULL, titulo TEXT NOT NULL, local TEXT NOT NULL DEFAULT '', notas TEXT NOT NULL DEFAULT '',
  inicio INTEGER NOT NULL, fim INTEGER NOT NULL, dia_inteiro INTEGER NOT NULL DEFAULT 0,
  regra TEXT, excecoes TEXT NOT NULL DEFAULT '',
  pai_id INTEGER REFERENCES eventos(id) ON DELETE CASCADE, ocorrencia INTEGER,
  lembrete_min INTEGER, criado_em INTEGER NOT NULL, alterado_em INTEGER NOT NULL
);
CREATE INDEX eventos_agenda_inicio ON eventos(agenda_id, inicio);
CREATE INDEX eventos_pai ON eventos(pai_id);
-- um aviso por ocorrencia: estado 1 na tela, 2 dispensado, 3 adiado ate "ate"
CREATE TABLE eventos_avisos (
  evento_id INTEGER NOT NULL REFERENCES eventos(id) ON DELETE CASCADE, ocorrencia INTEGER NOT NULL,
  estado INTEGER NOT NULL, ate INTEGER, PRIMARY KEY (evento_id, ocorrencia)
);
INSERT INTO agendas (nome, cor, ordem) VALUES ('Pessoal', '#e2445c', 0);