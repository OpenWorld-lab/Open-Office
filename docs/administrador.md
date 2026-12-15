# Guia de administração

## Instalar

Baixe o instalador da [última versão](https://github.com/OpenWorld-lab/Open-Office/releases/latest):

| Sistema | Arquivo |
|---|---|
| Windows 10 e 11 | `.exe` (recomendado) ou `.msi` |
| Linux | `.AppImage` (qualquer distribuição) ou `.deb` (Debian, Ubuntu) |
| macOS 11 ou mais novo | `.dmg` (`aarch64` para chip Apple, `x64` para Intel) |

No Mac, o app ainda não é assinado pela Apple. Na primeira vez, abra com o botão direito e escolha "Abrir".

## Onde ficam os dados

Tudo fica numa pasta só (aparece em Configurações → Pasta de dados):

| Sistema | Pasta |
|---|---|
| Windows | `%APPDATA%\org.openworld.openoffice` |
| Linux | `~/.local/share/org.openworld.openoffice` |
| macOS | `~/Library/Application Support/org.openworld.openoffice` |

Dentro dela:
- `open-office.db`: notas, tarefas e configurações;
- `anexos/`: imagens das notas;
- `backups/`: cópias do banco.

Para sincronizar entre computadores, pode colocar essa pasta numa pasta sincronizada sua. Só não deixe o Open Office aberto em dois computadores ao mesmo tempo com a mesma pasta.

## Backup e restauração

- **Automático:** todo dia, na primeira vez que o app abre (ou na virada do dia, se ele ficar aberto), é salvo `backups/AAAA-MM-DD.db`. Ficam os 7 mais novos.
- **Manual:** Configurações → "Fazer backup agora" salva onde você escolher. As imagens das notas não entram nesse arquivo: copie também a pasta `anexos/`.
- **Restaurar:** Configurações → "Restaurar de um arquivo…" ou "Restaurar" ao lado de um backup automático.
  - Antes de trocar os dados, o app salva `backups/antes-de-restaurar-AAAA-MM-DD-HHMMSS.db`, então dá para voltar atrás.
  - Todas as janelas recarregam sozinhas.
  - Backups de versões mais novas do app são recusados: atualize antes.

## Atualização

O app confere se há versão nova ao abrir, no máximo uma vez a cada 6 horas. Se houver, baixa em segundo plano e avisa no launcher; a versão nova entra quando você fecha o Open Office. As atualizações são assinadas: o app só instala o que foi assinado com a chave do projeto.

## Bandeja

Com "Continuar rodando na bandeja" ligado (padrão), fechar o launcher deixa o app perto do relógio para os lembretes chegarem. Para fechar de vez, use "Sair" no menu do ícone. Abrir o programa de novo só traz a janela que já está aberta.

## Variáveis de ambiente

| Variável | Para quê |
|---|---|
| `OPEN_OFFICE_HOME` | Usa outra pasta de dados (testes, cópia portátil). |
| `OPEN_OFFICE_NO_UPDATE=1` | Não confere nem instala atualizações. |