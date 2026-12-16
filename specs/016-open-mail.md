# 016 — open-mail

Cliente de e-mail para uma conta que já existe, por IMAP (entrada) e SMTP (saída). As mensagens ficam numa cópia no SQLite; a senha fica no cofre do sistema. Esquema em [../database/sqlite/006-mail.sql](../database/sqlite/006-mail.sql).

## Contas

- **Adicionar:** nome, e-mail e senha. Pelo domínio do endereço o app preenche os servidores (provedores comuns; nos outros, `imap.<domínio>` e `smtp.<domínio>`). Em "Servidores" dá para mudar usuário, servidor, porta e segurança.
- **Conferir antes de guardar:** salvar entra no IMAP, lista as pastas e testa o SMTP. Só guarda se os dois funcionarem; o erro aparece em português.
- **Senha:** no Credential Manager (Windows), Keychain (Mac) ou Secret Service (Linux), com o nome "Open Office Mail". Nunca no banco nem no backup. Nos testes (`OPEN_OFFICE_HOME`) vai para um arquivo na pasta de teste.
- **Segurança:** entrada só por TLS (porta 993); saída por TLS (465) ou STARTTLS (587). Sem criptografia só para `localhost` (testes).
- **Várias contas:** escolhe na lateral. "Tirar conta" apaga a cópia local e a senha; no servidor nada muda.
- **Assinatura:** texto que entra no fim das mensagens novas, respostas e encaminhadas.

## Pastas e sincronização

- As pastas vêm do servidor. Entrada, Rascunhos, Enviados, Arquivo, Spam e Lixeira são reconhecidas pelos atributos do servidor (`\Sent`, `\Trash`…) ou pelo nome, e aparecem primeiro, com nome em português. Nomes em UTF-7 modificado são decodificados.
- **Primeira vez:** as 300 mensagens mais novas da pasta (só o cabeçalho). Depois, só o que chegou (UID maior que o último guardado) e as marcas das que já estavam; as que sumiram do servidor saem daqui. Se o `UIDVALIDITY` mudar, a pasta é baixada de novo.
- **Quando:** ao abrir, ao trocar de pasta, a cada 3 minutos com o app aberto e no botão ⟳ (F5).
- O corpo inteiro só é baixado ao abrir a mensagem, e fica guardado.

## Ler

- Lista: remetente (nos Enviados, o destinatário), assunto, data curta, sinais de anexo, respondida e estrela; não lidas em negrito com bolinha. Contador de não lidas em cada pasta.
- Abrir marca como lida (no servidor também).
- **HTML:** num quadro sem scripts. Imagens de fora da mensagem não carregam (ninguém fica sabendo que você abriu); imagens dentro da mensagem (`cid:`) aparecem. Links abrem no navegador do sistema; `mailto:` abre uma mensagem nova.
- Mensagem só de texto aparece como texto.
- **Anexos:** botões com nome e tamanho; clicar salva onde a pessoa escolher.
- **Busca:** no remetente, destinatários e assunto da pasta aberta (Ctrl+F).

## Agir

- Responder, Responder a todos (tira o próprio endereço e repetidos), Encaminhar. A resposta cita o texto original com `>` e leva `In-Reply-To` e `References`; a original fica marcada como respondida.
- Estrela, marcar como não lida, mover para outra pasta.
- **Apagar** manda para a Lixeira; na Lixeira (ou sem Lixeira) pergunta e apaga de vez.
- Teclado: Ctrl+N escrever, Ctrl+R responder, Ctrl+Shift+R todos, Delete apagar, ↑/↓ (ou J/K) andar na lista.

## Escrever

- Para, Cc, Cco (vírgula ou ponto e vírgula), assunto, texto puro, anexos.
- Ctrl+Enter envia. Sem destinatário não envia; sem assunto pergunta. Fechar com algo escrito pergunta se descarta.
- Depois de enviar, uma cópia vai para Enviados com `APPEND`, menos nos provedores que já guardam sozinhos.

## Fora desta versão

- Rascunhos guardados, texto com formatação, regras e filtros, notificação de mensagem nova, login por OAuth, conversas agrupadas, busca no servidor.