const {
  default: makeWASocket, useMultiFileAuthState, DisconnectReason, downloadMediaMessage
} = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');
const sharp = require('sharp');
const ffmpeg = require('ffmpeg-static');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');

const run = promisify(execFile);
const AUTH_DIR = path.join(__dirname, 'auth_info_baileys');
const TEMP_DIR = path.join(__dirname, 'temp');
const MAX_SECONDS = Math.max(1, Number(process.env.MAX_VIDEO_SECONDS || 6));
const PREFIX = process.env.PREFIX || '/';
const logger = pino({ level: 'silent' });

function unwrap(message) {
  let m = message;
  while (m?.ephemeralMessage || m?.viewOnceMessage || m?.viewOnceMessageV2) {
    m = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message;
  }
  return m || {};
}
function findMedia(message) {
  const m = unwrap(message);
  for (const type of ['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage']) {
    if (m[type]) return { type, data: m[type] };
  }
  return null;
}
async function getBuffer(sock, message) {
  return downloadMediaMessage(message, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
}
async function quotedMedia(sock, msg) {
  const current = unwrap(msg.message);
  const ctx = current.extendedTextMessage?.contextInfo ||
    current.imageMessage?.contextInfo ||
    current.videoMessage?.contextInfo ||
    current.documentMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  const quoted = { key: { remoteJid: msg.key.remoteJid, fromMe: false, id: ctx.stanzaId, participant: ctx.participant }, message: ctx.quotedMessage };
  const media = findMedia(quoted.message);
  if (!media) return null;
  return { buffer: await getBuffer(sock, quoted), type: media.type, data: media.data };
}
async function handleMessage(sock, msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast') return;
  const m = unwrap(msg.message);
  const text = (m.conversation || m.extendedTextMessage?.text || m.imageMessage?.caption || m.videoMessage?.caption || '').trim();
  const command = text.split(/\s+/)[0].toLowerCase();
  const direct = findMedia(msg.message);

  if (['/menu', '/ajuda'].includes(command)) {
    return sock.sendMessage(jid, { text: '*Sticker Sound Bot*\n\n/sticker — imagem para figurinha\n/video — vídeo curto para figurinha animada\n/som — extrai áudio de vídeo\n\nUse o comando na legenda da mídia ou responda à mídia com o comando.' }, { quoted: msg });
  }
  if (!['/sticker', '/video', '/som'].includes(command)) {
    if (direct?.type === 'audioMessage') {
      const buffer = await getBuffer(sock, msg);
      return sock.sendMessage(jid, { audio: buffer, mimetype: direct.data.mimetype || 'audio/mpeg', ptt: !!direct.data.ptt }, { quoted: msg });
    }
    return;
  }

  let input;
  let output;
  try {
    let media = null;
    if (direct && ['imageMessage', 'videoMessage'].includes(direct.type)) {
      media = { buffer: await getBuffer(sock, msg), type: direct.type, data: direct.data };
    } else {
      media = await quotedMedia(sock, msg);
    }
    if (!media) return sock.sendMessage(jid, { text: 'Envie uma imagem/vídeo com o comando na legenda ou responda à mídia com o comando.' }, { quoted: msg });

    await fs.mkdir(TEMP_DIR, { recursive: true });
    input = path.join(TEMP_DIR, Date.now() + '-input');
    await fs.writeFile(input, media.buffer);

    if (command === '/sticker') {
      if (media.type !== 'imageMessage') return sock.sendMessage(jid, { text: 'Para /sticker, use uma imagem. Para vídeo, use /video.' }, { quoted: msg });
      const webp = await sharp(media.buffer).rotate().resize(512, 512, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
      await sock.sendMessage(jid, { sticker: webp }, { quoted: msg });
      return;
    }

    if (media.type !== 'videoMessage') return sock.sendMessage(jid, { text: 'Esse comando precisa de um vídeo.' }, { quoted: msg });
    const duration = Number(media.data.seconds || 0);
    if (duration > MAX_SECONDS) return sock.sendMessage(jid, { text: 'O vídeo excede o limite configurado de ' + MAX_SECONDS + ' segundos.' }, { quoted: msg });

    if (command === '/video') {
      output = input + '.webp';
      await run(ffmpeg, ['-y', '-i', input, '-t', String(MAX_SECONDS), '-vf', 'fps=12,scale=512:512:force_original_aspect_ratio=decrease:flags=lanczos,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000', '-loop', '0', '-an', '-vsync', '0', '-q:v', '70', output]);
      await sock.sendMessage(jid, { sticker: await fs.readFile(output) }, { quoted: msg });
    } else {
      output = input + '.mp3';
      await run(ffmpeg, ['-y', '-i', input, '-vn', '-t', String(MAX_SECONDS), '-ac', '2', '-b:a', '128k', output]);
      await sock.sendMessage(jid, { audio: await fs.readFile(output), mimetype: 'audio/mpeg', ptt: false }, { quoted: msg });
    }
  } catch (err) {
    console.error('Falha ao processar mídia:', err?.message || err);
    await sock.sendMessage(jid, { text: 'Não consegui processar essa mídia. Tente um arquivo menor ou outro formato.' }, { quoted: msg }).catch(() => {});
  } finally {
    if (input) await fs.unlink(input).catch(() => {});
    if (output) await fs.unlink(output).catch(() => {});
  }
}

async function start() {
  await fs.mkdir(TEMP_DIR, { recursive: true });
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const sock = makeWASocket({ auth: state, logger, printQRInTerminal: false, browser: ['Sticker Sound Bot', 'Chrome', '1.0.0'] });

  // Pairing code: no QR scan is needed. Set PHONE_NUMBER in Wispbyte variables.
  if (!state.creds.registered) {
    const phoneNumber = String(process.env.PHONE_NUMBER || '').replace(/\\D/g, '');
    if (!phoneNumber) {
      console.log('Configure PHONE_NUMBER nas variáveis do Wispbyte (ex.: 5511999999999) para gerar o código de pareamento.');
    } else {
      setTimeout(async () => {
        try {
          if (!state.creds.registered) {
            const code = await sock.requestPairingCode(phoneNumber);
            console.log('\\nCÓDIGO DE PAREAMENTO DO WHATSAPP: ' + code + '\\n');
            console.log('No celular: WhatsApp > Aparelhos conectados > Conectar aparelho > Conectar com número de telefone.');
          }
        } catch (err) {
          console.error('Não foi possível gerar o código de pareamento:', err?.message || err);
        }
      }, 3000);
    }
  }

  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\nEscaneie no WhatsApp > Aparelhos conectados:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') console.log('Sticker Sound Bot conectado!');
    if (connection === 'close') {
      const status = lastDisconnect?.error?.output?.statusCode;
      if (status !== DisconnectReason.loggedOut) {
        console.log('Conexão encerrada. Tentando reconectar...');
        setTimeout(start, 3000);
      } else {
        console.log('Sessão desconectada. Remova a pasta auth_info_baileys e conecte novamente.');
      }
    }
  });
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const msg of messages) {
      try { await handleMessage(sock, msg); }
      catch (err) { console.error('Erro:', err?.message || err); }
    }
  });
}
start().catch(err => { console.error('Não foi possível iniciar o bot:', err); process.exit(1); });
