-- 003: detalhes das tarefas (open-tasks)
-- prazo_com_hora: 1 quando o prazo tem hora; 0 quando e so a data (prazo = meia-noite local)
ALTER TABLE tarefas ADD COLUMN prazo_com_hora INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tarefas ADD COLUMN feita_em INTEGER;
-- aviso do lembrete: 0 esperando a hora, 1 na tela, 2 dispensado
ALTER TABLE tarefas ADD COLUMN aviso INTEGER NOT NULL DEFAULT 0;
CREATE INDEX tarefas_lista ON tarefas(lista_id, pai_id, ordem);