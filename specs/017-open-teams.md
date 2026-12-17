# 017 — open-teams

Conversas e canais pela rede aberta **Matrix**, com criptografia de ponta a ponta. Funciona com qualquer conta Matrix (servidor público ou próprio). Usa a biblioteca oficial `matrix-sdk` (Rust). Decisão registrada no CHANGELOG: Matrix no lugar da ideia antiga de rede local (mDNS + WebRTC) da [011](011-apps-futuros.md).

## Conta

- **Entrar:** servidor (padrão `matrix.org`; aceita nome do servidor ou endereço `https://`), usuário (`ana` ou `@ana:servidor`) e senha. Erros em português (senha errada, servidor fora do ar, espera pedida pelo servidor).
- **Criar conta:** fora do app; o link abre a página de cadastro no navegador.
- **Sessão:** o token da sessão e a senha do banco local ficam no cofre do sistema ("Open Office Teams"). Nada vai para o banco do Open Office nem para o backup. Nos testes (`OPEN_OFFICE_HOME`) vão para arquivos na pasta de teste.
- **Cópia local:** a biblioteca guarda salas, chaves de criptografia e mensagens num banco SQLite cifrado em `<dados>/teams/`.
- **Sair da conta:** encerra a sessão no servidor e apaga a cópia local e os segredos.
- Uma conta por vez.

## Criptografia

- Canais e conversas criados pelo app nascem cifrados (Megolm). Só quem está na sala lê.
- Mensagem que este aparelho não consegue abrir (de antes de entrar neste computador) aparece como "mensagem cifrada"; a **chave de recuperação** (backup de chaves feito em outro app Matrix) libera as antigas.
- Verificação de aparelhos por emoji fica para depois.

## Salas

- Lateral com três grupos: **Convites**, **Conversas** (diretas, com avatar) e **Canais** (#). Ordem: atividade mais recente. Contador de não lidas. Filtro por nome (Ctrl+K).
- **+ Conversa** (Ctrl+N): endereço `@pessoa:servidor`; reaproveita a conversa direta se já existir.
- **+ Canal:** nome, assunto e convidados (separados por vírgula).
- **Entrar num canal pelo endereço** (`#nome:servidor` ou `!id:servidor`).
- **Convite:** aceitar ou recusar. **Convidar** e **Sair** no topo da conversa (sair pergunta antes).
- Espaços (grupos de salas) não aparecem nesta versão.

## Conversa

- Mensagens agrupadas por dia (Hoje, Ontem, data) e por pessoa (seguidas em até 5 min ficam juntas). Cor e iniciais estáveis por pessoa.
- Texto (com markdown ao mandar), avisos, imagens (miniatura; clicar salva), arquivos (nome e tamanho; clicar salva), entradas, saídas, convites e mudanças de nome/assunto.
- Carrega 40 por vez; rolar até o topo traz as anteriores.
- **Mandar:** Enter envia, Shift+Enter quebra linha; 📎 manda arquivos (até 50 MB cada).
- Ao ver a conversa, manda o recibo de leitura da última mensagem.
- **Ao vivo:** a sincronização roda em segundo plano enquanto o app está aberto (espera de 25 s); quando algo muda, a lista e a conversa aberta se atualizam. Se a rede cair, tenta de novo a cada 10 s e avisa.

## Chamadas (v0.11)

- **Voz e vídeo entre duas pessoas**, nas conversas diretas (📞 e 🎥 no topo). Padrão de chamadas do Matrix (`m.call.*`, versão 1) sobre WebRTC: o sinal passa pela sala (cifrado, se a sala for cifrada); áudio e vídeo vão direto entre os dois, ou pelo servidor TURN que o próprio servidor Matrix oferecer. Sem TURN, só funciona quando os dois se alcançam direto.
- **Ligar:** pega microfone (e câmera), manda o convite (vale 60 s); sem resposta, desliga com "Ninguém atendeu".
- **Receber:** tela cheia com toque (dois bipes, sem arquivo de som), **Atender**, **Atender só com voz** (chamada de vídeo) ou **Recusar**. Convite antigo (fora do prazo) não toca. Se atender ou recusar em outro aparelho, aqui para de tocar. Ocupado numa chamada: a nova recebe "ocupado".
- **Durante:** vídeo da outra pessoa em tela cheia, o seu no canto (espelhado), relógio, microfone, câmera e desligar.
- Na conversa ficam "começou uma chamada", "recusou" e "Chamada encerrada".
- Permissão: o sistema pede acesso a microfone e câmera na primeira vez. No Linux, chamadas dependem do WebView do sistema ter WebRTC ligado; se não tiver, aparece o erro.

## Chamadas em grupo (v0.12)

- Nos canais (e conversas com mais de duas pessoas): 📞 e 🎥 no topo começam ou entram na chamada do canal. Até **6 pessoas**.
- **Em malha:** cada pessoa conecta direto com cada outra, com o mesmo padrão `m.call.*` das chamadas 1:1, mais `conf_id` (a chamada do grupo) e `invitee` (para quem é cada convite). Não precisa de servidor de mídia.
- **Presença:** avisos `org.openworld.call.member` na sala (`acao`: `entrou`, `aqui` a cada 60 s, `saiu`; com `conf_id` e `video`). Quem não avisa há 150 s sai da conta. São eventos de mensagem, não de estado, para qualquer membro poder mandar sem permissão extra.
- **Quem liga para quem:** quem entrou antes liga para quem chegou (empate: o menor endereço liga). Quem chega atende sozinho, sem tocar.
- **No canal:** faixa "Chamada em grupo com N pessoas" com **Entrar** e **Entrar só com voz**; na conversa ficam "entrou/saiu da chamada em grupo" (os sinais de cada par ficam escondidos).
- **Durante:** grade com um quadro por pessoa (vídeo ou iniciais, nome, "conectando…"), o seu por último; microfone, câmera e sair.
- Não fala com as chamadas em grupo de outros apps Matrix (que usam servidor de mídia LiveKit); isso fica para depois.

## Fora desta versão

- Chamadas em grupo com outros apps Matrix e com mais de 6 pessoas, compartilhar tela, respostas em fio, reações, editar e apagar, digitando…, notificações do sistema, verificação de aparelhos, várias contas, espaços.