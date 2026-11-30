# Sticker Sound Bot

Bot de WhatsApp com conexão por QR Code, feito em Node.js.

## Recursos
- Conexão pelo QR Code no terminal.
- Recebe imagem e cria figurinha estática.
- Recebe vídeo curto e cria figurinha animada (WebP).
- Extrai o áudio de um vídeo e envia como mensagem de áudio separada.
- Comandos: `/menu`, `/ajuda`, `/sticker`, `/video`, `/som`.

## Requisitos
- Node.js 20 ou superior.
- FFmpeg disponível no ambiente.
- Armazenamento persistente para a pasta `auth_info_baileys`.

## Instalação
```bash
npm install
npm start
```

Na primeira execução, leia o QR Code pelo WhatsApp em **Aparelhos conectados**. Não compartilhe a pasta `auth_info_baileys`: ela contém a sessão da sua conta.

## Wispbyte
Configure um serviço Node.js com Node 20+, envie os arquivos deste repositório, execute `npm install` e use `npm start`. Garanta que a hospedagem mantenha o processo ativo e preserve os arquivos de autenticação entre reinicializações. O FFmpeg precisa estar instalado e acessível no PATH.

## Uso
- Envie uma imagem com a legenda `/sticker`.
- Envie um vídeo curto com a legenda `/video` para gerar figurinha animada.
- Envie um vídeo com `/som` para extrair e receber o áudio.
- Envie `/menu` para ver os comandos.

## Limitação importante
O WhatsApp não oferece, por esta integração, um formato oficial de figurinha com áudio incorporado. Por isso, o bot envia a figurinha e o áudio como mensagens separadas. A automação usa uma biblioteca não oficial baseada no WhatsApp Web; atualizações podem interromper a conexão e o uso pode envolver risco de restrições da conta. Use preferencialmente um número secundário e respeite os termos do WhatsApp.


## Conectar sem QR Code (código de pareamento)

1. No painel do Wispbyte, abra **Startup / Inicialização > Variáveis**.
2. Crie a variável `PHONE_NUMBER` com o número que será conectado, em formato internacional, somente números (ex.: `5511999999999`, sem `+`, espaços ou traços).
3. Salve e reinicie o servidor.
4. Copie o código de pareamento exibido no Console.
5. No WhatsApp do número informado, abra **Aparelhos conectados > Conectar aparelho > Conectar com número de telefone** e digite o código.

O código é temporário e deve ser usado apenas no WhatsApp do titular. Não compartilhe o código nem a pasta `auth_info_baileys`. Depois da primeira conexão, a sessão fica salva e o bot deverá reconectar sem pedir outro código.
