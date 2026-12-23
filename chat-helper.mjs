// OBS Deck: chat helper for the PC. Needs Node 22+ and no packages.
// YouTube does not let a page on the tablet read its chat, so this script reads
// it on the PC and relays it through obs-websocket (BroadcastCustomEvent).
// It also looks up the current key of the Kick chat server for the panel.
// The YouTube channel comes from the panel settings, or from the command line:
//   node chat-helper.mjs @channel
import fs from 'node:fs';
import path from 'node:path';

const TAG = 'obs-deck-chat';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  'Cookie': 'SOCS=CAI', // skips the cookie consent page
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);

let channel = process.argv[2] || '';
let status = { state: 'wait', text: 'sem canal' };
let generation = 0;

// ---------- OBS ----------
let ws = null, ready = false;
async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Buffer.from(d).toString('base64');
}
function obsConfig() {
  const file = path.join(process.env.APPDATA || '', 'obs-studio/plugin_config/obs-websocket/config.json');
  let c = {};
  try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  return { port: process.env.OBS_PORT || c.server_port || 4455, password: process.env.OBS_PASSWORD || c.server_password || '' };
}
function send(data) {
  if (!ready) return;
  ws.send(JSON.stringify({ op: 6, d: { requestType: 'BroadcastCustomEvent', requestId: 'yt', requestData: { eventData: { tag: TAG, from: 'helper', ...data } } } }));
}
function setStatus(state, text) {
  if (text !== status.text) log('YouTube:', text);
  status = { state, text };
  send({ status });
}
function connectObs() {
  const { port, password } = obsConfig();
  ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.onmessage = async (ev) => {
    const { op, d } = JSON.parse(ev.data);
    if (op === 0) {
      const ident = { rpcVersion: 1, eventSubscriptions: 1 };
      if (d.authentication) ident.authentication = await sha(await sha(password + d.authentication.salt) + d.authentication.challenge);
      ws.send(JSON.stringify({ op: 1, d: ident }));
    } else if (op === 2) {
      ready = true; log('Conectado ao OBS.');
      send({ status, ask: true, ...(kickKey && { kick: kickKey }) }); // asks the panel which channel to read
    } else if (op === 5 && d.eventType === 'CustomEvent') {
      const e = d.eventData || {};
      if (e.tag !== TAG || e.from !== 'panel') return;
      if ((e.youtube || '') !== channel) { channel = e.youtube || ''; run(); } else send({ status });
    }
  };
  ws.onclose = () => {
    if (ready) log('OBS fechado. Esperando ele abrir...');
    ready = false; setTimeout(connectObs, 5000);
  };
  ws.onerror = () => {};
}

// ---------- Kick ----------
let kickKey = null;
async function findKickKey() {
  try {
    const r = await fetch('https://web.kick.com/api/v1/realtime/connection', {
      method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ client: { id: crypto.randomUUID(), type: 'web' }, capabilities: { accepted_providers: [{ provider: 'pusher' }] } }),
    });
    const { app_key, cluster } = (await r.json()).data.connections.find((c) => c.provider === 'pusher').credentials;
    kickKey = { app_key, cluster }; send({ kick: kickKey });
    log('Kick: chave do chat atualizada.');
  } catch (e) { log('Kick: não consegui a chave do chat, o painel usa a última que tem.'); }
}

// ---------- YouTube ----------
function liveUrl(c) {
  const v = c.match(/(?:[?&]v=|youtu\.be\/|\/live\/)([\w-]{11})/);
  if (v) return { videoId: v[1] };
  const id = c.match(/UC[\w-]{22}/);
  if (id) return { url: `https://www.youtube.com/channel/${id[0]}/live` };
  const h = c.match(/@[^/?\s]+/);
  return { url: `https://www.youtube.com/${encodeURI(h ? h[0] : '@' + c)}/live` };
}
async function getText(url) {
  const r = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  if (r.status === 404) throw Object.assign(new Error('canal não encontrado'), { friendly: true });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function findVideo(c) {
  const t = liveUrl(c);
  if (t.videoId) return t.videoId;
  const html = await getText(t.url);
  const m = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/);
  return m && /"isLive(?:Now)?":true/.test(html) ? m[1] : null;
}
async function openChat(videoId) {
  const html = await getText(`https://www.youtube.com/live_chat?is_popout=1&v=${videoId}`);
  const version = (html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/) || [])[1];
  const raw = (html.match(/(?:window\["ytInitialData"\]|var ytInitialData)\s*=\s*(\{.*?\});\s*<\/script>/s) || [])[1];
  if (!version || !raw) return null;
  const chat = JSON.parse(raw).contents?.liveChatRenderer;
  if (!chat) return null;
  // The second menu entry is "Live chat" (everything); the first is "Top chat" (filtered).
  const menu = chat.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems;
  const all = menu?.[1]?.continuation?.reloadContinuationData?.continuation;
  return { version, continuation: all || nextOf(chat).continuation };
}
function nextOf(c) {
  const n = c.continuations?.[0] || {};
  return n.invalidationContinuationData || n.timedContinuationData || n.reloadContinuationData || {};
}
function parts(runs) {
  return (runs || []).map((r) => {
    if (!r.emoji) return { t: r.text || '' };
    if (!r.emoji.isCustomEmoji) return { t: r.emoji.emojiId || '' };
    return { t: r.emoji.shortcuts?.[0] || '', img: r.emoji.image?.thumbnails?.[0]?.url };
  });
}
function parseItem(item) {
  const r = item?.liveChatTextMessageRenderer || item?.liveChatPaidMessageRenderer || item?.liveChatMembershipItemRenderer;
  if (!r) return null;
  const p = parts(r.message?.runs || r.headerSubtext?.runs);
  const amount = r.purchaseAmountText?.simpleText;
  if (amount) p.unshift({ t: `[${amount}] ` });
  return { id: r.id, uid: r.authorExternalChannelId, name: (r.authorName?.simpleText || '?').replace(/^@/, ''), parts: p, hl: !item.liveChatTextMessageRenderer };
}
async function readChat(chat, alive) {
  let { continuation } = chat, first = true, fails = 0;
  while (alive() && continuation) {
    let data;
    try {
      const r = await fetch('https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?prettyPrint=false', {
        method: 'POST', headers: { ...HEADERS, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: chat.version } }, continuation }),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      data = await r.json(); fails = 0;
    } catch (e) {
      if (++fails >= 5) throw e;
      await sleep(3000); continue;
    }
    const c = data.continuationContents?.liveChatContinuation;
    if (!c) return; // the live ended
    let msgs = [];
    const removed = [], banned = [];
    for (const a of c.actions || []) {
      const m = parseItem(a.addChatItemAction?.item);
      if (m) msgs.push(m);
      if (a.removeChatItemAction) removed.push(a.removeChatItemAction.targetItemId);
      if (a.removeChatItemByAuthorAction) banned.push(a.removeChatItemByAuthorAction.externalChannelId);
    }
    if (first) { msgs = msgs.slice(-15); first = false; }
    if (!alive()) return;
    if (msgs.length || removed.length || banned.length) send({ msgs, removed, banned });
    const n = nextOf(c);
    continuation = n.continuation;
    await sleep(Math.min(Math.max(n.timeoutMs || 2000, 1000), 3000));
  }
}
async function run() {
  const mine = ++generation, alive = () => mine === generation;
  if (!channel) return setStatus('wait', 'sem canal');
  setStatus('wait', 'procurando live');
  while (alive()) {
    try {
      const videoId = await findVideo(channel);
      const chat = videoId && await openChat(videoId);
      if (!alive()) return;
      if (chat?.continuation) { setStatus('ok', 'conectado'); await readChat(chat, alive); }
      if (alive()) setStatus('wait', videoId && !chat ? 'live sem chat' : 'fora do ar');
    } catch (e) {
      if (alive()) setStatus('bad', e.friendly ? e.message : 'erro: ' + e.message);
    }
    await sleep(30000);
  }
}

log('Ajudante do chat. Deixe esta janela aberta durante a live.');
connectObs();
run();
findKickKey();
setInterval(findKickKey, 3600000);
setInterval(() => send({ status, ...(kickKey && { kick: kickKey }) }), 15000); // tells the panel the helper is still here
