# OBS Deck

Transforme um tablet ou celular velho em um **Stream Deck para o OBS**: um único arquivo HTML, sem instalar nada, que conversa direto com o OBS pelo WebSocket.

Feito e testado num **Galaxy Tab 2 7" de 2012** (LineageOS 14.1 / Android 7.1, WebView 81) controlando o **OBS 33**. Se roda nele, roda em quase tudo.

## O que ele faz

- **Cenas**: um botão para cada cena do OBS, lidas automaticamente. A cena no ar fica verde; no modo estúdio, a de preview fica laranja.
- **Áudio**: botão de mudo para cada fonte de áudio (microfone, áudio do desktop etc.), vermelho quando mutado.
- **Controles**: iniciar/encerrar live (com confirmação antes de encerrar), gravar, pausar gravação e modo estúdio.
- **Status da live**, com cores de semáforo:
  - **Bitrate** de envio e aviso de reconexão
  - **Rede**: % de frames perdidos e congestionamento
  - **FPS** atual comparado com a meta
  - **CPU** e memória do OBS
  - **Codificação** e **renderização**: frames atrasados
- **Chat da Twitch, da Kick e do YouTube** juntos numa lista só, com emotes. O botão 💬 abre e fecha o chat (deitado, uma coluna fina ao lado das cenas) e mostra quantas mensagens novas chegaram.
- Indicadores **AO VIVO** e **REC** com o tempo decorrido.
- Funciona em pé ou deitado, tem botão de tela cheia e reconecta sozinho se o OBS fechar.

Tudo se atualiza sozinho: se você cria uma cena, muta algo pelo próprio OBS ou começa a gravar pelo PC, o painel acompanha.

## Como usar

1. **No OBS**: *Ferramentas → Configurações do servidor WebSocket*, marque **Ativar servidor WebSocket** e anote a porta (padrão `4455`) e a senha.
2. **No Windows**: libere a porta no firewall para o IP do tablet (PowerShell como administrador):
   ```powershell
   New-NetFirewallRule -DisplayName "OBS WebSocket (tablet)" -Direction Inbound -Protocol TCP -LocalPort 4455 -RemoteAddress IP_DO_TABLET -Action Allow
   ```
3. **No tablet**: copie o `obs-deck.html` para ele e abra no navegador. Exemplo com adb:
   ```powershell
   adb push obs-deck.html /sdcard/obs-deck.html
   ```
   Depois abra `file:///sdcard/obs-deck.html` no navegador do tablet.
4. Na primeira vez, o painel pede o **IP do PC**, a **porta** e a **senha**. Elas ficam salvas no navegador do tablet e podem ser trocadas a qualquer momento pelo botão ⚙.

O PC e o tablet precisam estar na mesma rede.

## Chat

Toque em ⚙ e preencha os canais que usar (nome ou link). Não precisa de login: o painel só lê o chat, não envia mensagens.

- **Twitch** e **Kick** conectam direto do tablet.
- **YouTube** não deixa uma página externa ler o chat, então precisa do ajudante no PC: com o [Node.js](https://nodejs.org) 22 ou mais novo, abra o `chat-helper.cmd` e deixe a janela aberta durante a live. Ele repassa as mensagens pela conexão que o OBS já tem, sem abrir outra porta. A live precisa ser pública.
- O ajudante também mantém o chat da **Kick** funcionando quando ela troca a chave do servidor.

Kick e YouTube são lidos do mesmo jeito que os sites deles fazem, não por uma API oficial. Se eles mudarem algo, o chat pode parar até o código ser atualizado.

## Requisitos

- OBS 28 ou mais novo (WebSocket 5 já vem embutido)
- Um navegador com JavaScript, mesmo antigo: o código evita recursos modernos e implementa o SHA-256 da autenticação em JS puro, então funciona até abrindo o arquivo direto do armazenamento (`file://`).

## Segurança

A senha do WebSocket fica salva no navegador do tablet. Quem tiver acesso ao tablet e estiver na sua rede consegue controlar o OBS, então mantenha a regra do firewall limitada ao IP do tablet.

## Licença

MIT
