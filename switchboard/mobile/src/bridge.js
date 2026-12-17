// Phone version of the desktop preload: provides `window.sb` with the same
// API, but runs the providers right here in the page. Accounts are signed in
// on the phone (Settings), or copied by scanning the setup QR code shown by
// the Mac app.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { BarcodeScanner, BarcodeFormat } from '@capacitor-mlkit/barcode-scanning';
import DiscordProvider from '../../src/providers/discord';
import MattermostProvider from '../../src/providers/mattermost';
import SlackProvider from '../../src/providers/slack';
import DemoProvider from '../../src/providers/demo';

const DEFAULT_VIEW = { mode: 'all', keys: [], groups: [], assign: {}, nicknames: {}, people: {}, pins: [], otherCollapsed: false, compact: false, flat: false, bigPictures: true, dmNames: true, showTimes: true, tags: [], tagOf: {}, backgrounds: {} };

// Stored in the app's private storage (not readable by other apps; backups are off).
let config = { mattermost: { url: '' }, slack: [], view: { ...DEFAULT_VIEW } };
let secrets = {};
const caches = {};

const listeners = {};
const emit = (event, payload) => (listeners[event] || []).forEach(fn => fn(payload));

const providers = new Map();
const statuses = {};

async function load() {
  const [c, s] = await Promise.all([Preferences.get({ key: 'config' }), Preferences.get({ key: 'secrets' })]);
  if (c.value) config = { ...config, ...JSON.parse(c.value) };
  config.view = { ...DEFAULT_VIEW, ...config.view };
  if (s.value) secrets = JSON.parse(s.value);
  for (const a of config.slack) {
    const { value } = await Preferences.get({ key: `cache-slack-${a.id}` });
    caches[a.id] = value ? JSON.parse(value) : null;
  }
  await addMacPictures();
}

// Pictures from the Mac app, built into the APK (see build.mjs). Each one is
// applied once per version, so a picture changed or removed on the phone stays
// that way until the Mac's picture for that person changes.
async function addMacPictures() {
  let pictures;
  try {
    pictures = await (await fetch('pictures.json')).json();
  } catch {
    return;
  }
  const applied = config.macPictures || {};
  const people = { ...config.view.people };
  let changed = false;
  for (const [key, image] of Object.entries(pictures)) {
    const mark = `${image.length}:${image.slice(-24)}`;
    if (applied[key] === mark) continue;
    applied[key] = mark;
    people[key] = { ...people[key], image };
    changed = true;
  }
  if (!changed) return;
  config.macPictures = applied;
  config.view = { ...config.view, people };
  await saveConfig();
}

// Native helper in android/.../FileViewerPlugin.java.
const FileViewer = registerPlugin('FileViewer');

// Things shared to Switchboard from other apps (android/.../ShareInPlugin.java):
// files copied into the app's cache, read back here as File objects. Held
// until the interface is listening, then handed over as a 'shared' event.
const ShareIn = registerPlugin('ShareIn');
let heldShare = null;
async function takeShare() {
  const { files = [], text = '', tooLarge = 0, failed = 0 } = await ShareIn.take().catch(() => ({}));
  if (!files.length && !text && !tooLarge && !failed) return;
  const list = await Promise.all(files.map(async f => {
    const blob = await (await fetch(Capacitor.convertFileSrc(f.path))).blob();
    return new File([blob], f.name, { type: f.type || blob.type });
  }));
  const share = { files: list, text, tooLarge, failed };
  if (listeners.shared?.length) emit('shared', share);
  else heldShare = share;
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
  reader.onerror = () => reject(new Error("Couldn't read the file"));
  reader.readAsDataURL(blob);
});

const saveConfig = () => Preferences.set({ key: 'config', value: JSON.stringify(config) });
const saveSecrets = () => Preferences.set({ key: 'secrets', value: JSON.stringify(secrets) });

// What a chat's unread state is after a new message, so the interface can match it
const countsOf = c => (c ? { unread: !!c.unread, unreadCount: c.unreadCount || 0, mentions: c.mentions || 0 } : null);

function startProvider(p) {
  providers.set(p.id, p);
  p.on('status', s => {
    statuses[p.id] = { provider: p.id, label: p.label, ...s };
    emit('status', statuses[p.id]);
  });
  // Copies, so the interface's changes don't leak back into the providers
  p.on('conversations', list => emit('conversations', { provider: p.id, list: list.map(c => ({ ...c })) }));
  p.on('message', ({ convId, message }) => emit('message', { key: `${p.id}:${convId}`, message, counts: countsOf(p.convs?.get(convId)) }));
  p.on('reaction', ({ convId, ...rest }) => emit('reaction', { key: `${p.id}:${convId}`, ...rest }));
  p.connect();
}

function stopProvider(id) {
  const p = providers.get(id);
  if (!p) return;
  p.removeAllListeners();
  p.disconnect();
  providers.delete(id);
  delete statuses[id];
  emit('conversations', { provider: id, list: [] });
  emit('status', { provider: id, state: 'off' });
}

function stopAll() {
  for (const id of [...providers.keys()]) stopProvider(id);
}

function startDiscord() {
  stopProvider('discord');
  if (secrets.discord) startProvider(new DiscordProvider(secrets.discord, { os: 'Android' }));
}

function startMattermost() {
  stopProvider('mattermost');
  if (secrets.mattermost && config.mattermost.url) {
    startProvider(new MattermostProvider(config.mattermost.url, secrets.mattermost, { poll: true }));
  }
}

function startSlack(a) {
  stopProvider(`slack-${a.id}`);
  const sec = secrets[`slack-${a.id}`];
  if (!sec) return;
  caches[a.id] ??= null;
  startProvider(new SlackProvider({
    teamId: a.id,
    teamName: a.name,
    userToken: sec.userToken,
    appToken: sec.appToken,
    cache: {
      load: () => caches[a.id],
      save: data => {
        caches[a.id] = data;
        Preferences.set({ key: `cache-slack-${a.id}`, value: JSON.stringify(data) });
      },
    },
  }));
}

function startAll() {
  startDiscord();
  startMattermost();
  for (const a of config.slack) startSlack(a);
}

// Signing in on the phone itself (Settings → Discord / Mattermost / Slack), the
// same steps as the Mac app's. The login pages run in WebLoginPlugin.java.
const WebLogin = registerPlugin('WebLogin');

function normalizeUrl(url) {
  url = String(url || '').trim();
  if (!url) throw new Error('Type your server address first');
  const u = new URL(/^https?:\/\//.test(url) ? url : `https://${url}`);
  if (u.protocol !== 'https:') throw new Error('Server address must use https');
  return u.origin;
}

async function useDiscordToken(token) {
  token = String(token || '').trim().replace(/^"|"$/g, '');
  if (!token) throw new Error('Paste a token first');
  secrets.discord = token;
  await saveSecrets();
  startDiscord();
  return settings();
}

async function useMattermostToken(base, token) {
  token = String(token || '').trim();
  if (!token) throw new Error('Paste a token first');
  config.mattermost.url = base;
  secrets.mattermost = token;
  await Promise.all([saveConfig(), saveSecrets()]);
  startMattermost();
  return settings();
}

async function scanOnce() {
  const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
  return barcodes[0]?.rawValue || '';
}

// Scans one setup code, or keeps reopening the scanner to collect every part
// of a multi-part code while the Mac cycles through them.
async function scanText() {
  let text = await scanOnce();
  if (!text) throw new Error('No code was scanned');
  if (!text.startsWith('SBP:')) return text;
  const parts = new Map();
  let session = null;
  let total = 0;
  for (let attempt = 0; attempt < 40; attempt++) {
    const m = /^SBP:(\w+):(\d+)\/(\d+):(.*)$/s.exec(text);
    if (m) {
      if (m[1] !== session) {
        session = m[1];
        parts.clear();
      }
      total = Number(m[3]);
      parts.set(Number(m[2]), m[4]);
      if (parts.size === total) return [...parts.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]).join('');
    }
    navigator.vibrate?.(20);
    text = await scanOnce().catch(() => '');
    if (!text) throw new Error(`Got ${parts.size} of ${total} parts. Tap Scan setup code to try again.`);
  }
  throw new Error('Could not collect every part of the code');
}

function settings() {
  return {
    platform: 'android',
    demo: DEMO,
    mattermostUrl: config.mattermost.url,
    hasDiscord: !!secrets.discord,
    hasMattermost: !!secrets.mattermost,
    slack: config.slack,
    webApps: [],
    view: config.view,
    display: display(),
    userAgent: '',
  };
}

// How big things are on the phone. zoom scales all text (Android's text zoom,
// via DisplayPlugin.java); chatText scales message text on top of that.
const ZOOMS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const CHAT_TEXT = [0.85, 1, 1.15, 1.3, 1.5];
const Display = registerPlugin('Display');
function display() {
  const d = config.display || {};
  return { zoom: ZOOMS.includes(d.zoom) ? d.zoom : 1, chatText: CHAT_TEXT.includes(d.chatText) ? d.chatText : 1 };
}
const applyZoom = () => Display.setTextZoom({ percent: Math.round(display().zoom * 100) }).catch(() => {});

function route(key) {
  const i = key.indexOf(':');
  const provider = providers.get(key.slice(0, i));
  if (!provider) throw new Error('That account is not connected');
  return { provider, convId: key.slice(i + 1) };
}

// "SB1:" (accounts) or "SBL:" (layout) + base64(deflate-raw(JSON)), from the Mac app.
async function decodeSetup(text) {
  const kind = { 'SB1:': 'accounts', 'SBL:': 'layout' }[text.slice(0, 4)];
  if (!kind) throw new Error('That is not a Switchboard setup code');
  const bytes = Uint8Array.from(atob(text.slice(4)), ch => ch.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return { kind, data: JSON.parse(await new Response(stream).text()) };
}

// Bottom sheet standing in for the desktop's native context menu.
function actionSheet(items) {
  return new Promise(resolve => {
    const overlay = document.createElement('div');
    overlay.className = 'sheet-overlay';
    const close = id => {
      overlay.remove();
      resolve(id);
    };
    const button = (label, cls, onclick) => {
      const b = document.createElement('button');
      b.className = `sheet-item ${cls}`;
      b.textContent = label;
      b.addEventListener('click', e => {
        e.stopPropagation();
        onclick();
      });
      return b;
    };
    const render = (list, title) => {
      const sheet = document.createElement('div');
      sheet.className = 'sheet';
      sheet.addEventListener('click', e => e.stopPropagation());
      if (title) {
        const t = document.createElement('div');
        t.className = 'sheet-title';
        t.textContent = title;
        sheet.append(t);
      }
      for (const item of list) {
        if (item.type === 'separator') {
          const sep = document.createElement('div');
          sep.className = 'sheet-sep';
          sheet.append(sep);
          continue;
        }
        const label = `${item.checked ? '✓ ' : ''}${item.label}${item.submenu ? '  ›' : ''}`;
        const b = button(label, '', () => (item.submenu ? overlay.replaceChildren(render(item.submenu, item.label)) : close(item.id)));
        b.disabled = item.enabled === false;
        sheet.append(b);
      }
      sheet.append(button('Cancel', 'sheet-cancel', () => close(null)));
      return sheet;
    };
    overlay.addEventListener('click', () => close(null));
    overlay.append(render(items));
    document.body.append(overlay);
  });
}

// Long-press on a chat or group header opens its menu. Native long-press
// events are swallowed so only ours (untrusted) reach the app, except in text
// fields, where the phone's own Paste / Select all bar has to keep working.
function enableLongPress() {
  let timer = null;
  let suppressClickUntil = 0;
  document.addEventListener('contextmenu', e => {
    if (e.isTrusted && !e.target.closest?.('textarea, input, [contenteditable]')) e.preventDefault();
  }, true);
  document.addEventListener('touchstart', e => {
    const target = e.target.closest('#convs .conv, #convs .group-head, #messages .msg-stack, #filters .tag-filter');
    if (!target) return;
    const { clientX, clientY } = e.touches[0];
    timer = setTimeout(() => {
      timer = null;
      suppressClickUntil = Date.now() + 800;
      navigator.vibrate?.(15);
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY }));
    }, 500);
  }, { passive: true });
  const cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  document.addEventListener('touchmove', cancel, { passive: true });
  document.addEventListener('touchend', cancel, { passive: true });
  document.addEventListener('click', e => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}

// index.html?demo shows sample conversations, for checking the layout.
const DEMO = new URLSearchParams(location.search).has('demo');
const ready = load().then(() => {
  applyZoom();
  return DEMO ? startProvider(new DemoProvider()) : startAll();
});

App.addListener('backButton', () => emit('hotkey', 'back'));
// Android freezes the app in the background; sockets come back dead.
App.addListener('resume', () => {
  for (const p of providers.values()) p.reconnect?.();
  emit('hotkey', 'refresh');
});
enableLongPress();
ShareIn.addListener('shared', () => takeShare());
takeShare();

window.sb = {
  platform: 'android',
  async getState() {
    await ready;
    return {
      settings: settings(),
      statuses,
      conversations: [...providers.values()].flatMap(p => p.conversations()).map(c => ({ ...c })),
    };
  },
  async fetchMessages(key, before) {
    const { provider, convId } = route(key);
    return provider.fetchMessages(convId, before);
  },
  async send(key, text, opts) {
    const { provider, convId } = route(key);
    return provider.send(convId, text, { replyTo: opts?.replyTo });
  },
  async thread(key, rootId) {
    const { provider, convId } = route(key);
    return provider.thread ? provider.thread(convId, rootId) : null;
  },
  async react(key, messageId, value, add) {
    const { provider, convId } = route(key);
    return provider.react(convId, messageId, value, add);
  },
  async reactors(key, messageId, reactionKey) {
    const { provider, convId } = route(key);
    return provider.reactors ? provider.reactors(convId, messageId, reactionKey) : [];
  },
  async setDisplay(patch) {
    const next = { ...display(), ...patch };
    config.display = { zoom: ZOOMS.includes(next.zoom) ? next.zoom : 1, chatText: CHAT_TEXT.includes(next.chatText) ? next.chatText : 1 };
    await saveConfig();
    applyZoom();
    emit('display', config.display);
    return config.display;
  },
  async members(key) {
    const { provider, convId } = route(key);
    if (!provider.members) throw new Error('Not available for this chat');
    return provider.members(convId);
  },
  async pinned(key) {
    const { provider, convId } = route(key);
    return provider.pinned ? provider.pinned(convId) : [];
  },
  async upload(key, files, text, opts) {
    const { provider, convId } = route(key);
    return provider.upload(convId, files, text, { replyTo: opts?.replyTo });
  },
  async fetchMedia(key, ref) {
    const { provider } = route(key);
    return provider.fetchMedia(ref);
  },
  // Downloads an attachment (with the login when it needs one) and opens it in
  // the phone's own viewer: PDF viewer, video player, Photos, Docs, ...
  async openFile(key, a) {
    let data;
    let type = '';
    if (a.ref) {
      ({ data, type } = await route(key).provider.fetchMedia(a.ref));
    } else if (/^https:\/\//.test(a.url || '')) {
      const res = await fetch(a.url);
      if (!res.ok) throw new Error(`Download failed (HTTP ${res.status})`);
      data = new Uint8Array(await res.arrayBuffer());
      type = res.headers.get('content-type') || '';
    } else {
      throw new Error('Nothing to open');
    }
    await FileViewer.open({ data: await toBase64(new Blob([data])), name: a.name || 'file', type: type.split(';')[0].trim() });
  },
  async searchGifs(query) {
    const source = providers.get('discord') || providers.get('mattermost');
    if (!source?.searchGifs) throw new Error('GIF search needs Discord or Mattermost. Add one in Settings first.');
    return source.searchGifs(query);
  },
  async markRead(key) {
    const { provider, convId } = route(key);
    return provider.markRead(convId);
  },
  async setView(view) {
    config.view = { ...DEFAULT_VIEW, ...view };
    await saveConfig();
  },
  // Accounts code: replaces every account and reconnects. Layout code: replaces
  // groups/nicknames/hidden chats (the page reloads to pick them up).
  async scanSetup() {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) {
      await BarcodeScanner.installGoogleBarcodeScannerModule();
      throw new Error('Downloading the QR scanner from Google. Try again in a few seconds.');
    }
    const text = await scanText();
    const { kind, data } = await decodeSetup(text);
    if (kind === 'layout') {
      // The code carries colors only; keep the pictures already on the phone.
      const people = { ...data.view?.people };
      for (const [key, p] of Object.entries(config.view.people || {})) {
        if (p.image) people[key] = { ...people[key], image: p.image };
      }
      config.view = { ...DEFAULT_VIEW, ...data.view, people };
      await saveConfig();
      return kind;
    }
    stopAll();
    secrets = {};
    config.slack = [];
    if (data.discord) secrets.discord = data.discord;
    if (data.mattermost) {
      secrets.mattermost = data.mattermost.token;
      config.mattermost.url = data.mattermost.url;
    }
    for (const a of data.slack || []) {
      secrets[`slack-${a.id}`] = { userToken: a.userToken, appToken: a.appToken };
      config.slack.push({ id: a.id, name: a.name });
    }
    await Promise.all([saveConfig(), saveSecrets()]);
    startAll();
    return kind;
  },
  async removeAll() {
    stopAll();
    secrets = {};
    config.slack = [];
    config.mattermost.url = '';
    await Promise.all([saveConfig(), saveSecrets()]);
  },

  // Discord: its own login page, or a pasted token.
  async discordBrowserLogin() {
    const { value } = await WebLogin.open({
      url: 'https://discord.com/login',
      mode: 'discord',
      title: 'Sign in to Discord',
      ignore: secrets.discord || '',
    });
    return useDiscordToken(value);
  },
  setDiscordToken: token => useDiscordToken(token),
  async removeDiscord() {
    delete secrets.discord;
    await saveSecrets();
    stopProvider('discord');
    await WebLogin.forget({ origin: 'https://discord.com' }).catch(() => {});
    return settings();
  },

  // Mattermost: the server's normal login page (SSO included), or a personal access token.
  async mattermostBrowserLogin(url) {
    const base = normalizeUrl(url);
    const { value } = await WebLogin.open({
      url: `${base}/login`,
      mode: 'cookie',
      title: 'Sign in to Mattermost',
      cookieUrl: base,
      cookieName: 'MMAUTHTOKEN',
      ignore: base === config.mattermost.url ? secrets.mattermost || '' : '',
    });
    return useMattermostToken(base, value);
  },
  setMattermostToken: (url, token) => useMattermostToken(normalizeUrl(url), token),
  async removeMattermost() {
    const base = config.mattermost.url;
    delete secrets.mattermost;
    await saveSecrets();
    stopProvider('mattermost');
    if (base) await WebLogin.forget({ origin: base, cookieName: 'MMAUTHTOKEN' }).catch(() => {});
    return settings();
  },

  // Slack: the two tokens from your own Slack app, as on the Mac.
  async addSlack(userToken, appToken) {
    userToken = String(userToken || '').trim();
    appToken = String(appToken || '').trim();
    if (!userToken.startsWith('xoxp-')) throw new Error('The User OAuth Token starts with xoxp-');
    if (!appToken.startsWith('xapp-')) throw new Error('The app-level token starts with xapp-');
    const res = await fetch('https://slack.com/api/auth.test', { method: 'POST', headers: { Authorization: `Bearer ${userToken}` } });
    const auth = await res.json();
    if (!auth.ok) throw new Error(`Slack rejected the user token (${auth.error})`);
    const account = { id: auth.team_id, name: auth.team };
    secrets[`slack-${account.id}`] = { userToken, appToken };
    config.slack = [...config.slack.filter(a => a.id !== account.id), account];
    await Promise.all([saveConfig(), saveSecrets()]);
    startSlack(account);
    return settings();
  },
  async removeSlack(id) {
    delete secrets[`slack-${id}`];
    config.slack = config.slack.filter(a => a.id !== id);
    delete caches[id];
    await Promise.all([saveConfig(), saveSecrets(), Preferences.remove({ key: `cache-slack-${id}` })]);
    stopProvider(`slack-${id}`);
    return settings();
  },
  popupMenu: items => actionSheet(items),
  copyText: text => navigator.clipboard?.writeText(text),
  setBadge() {},
  focus() {},
  // Capacitor hands navigation to other sites to the system browser.
  openExternal(url) {
    if (/^https?:\/\//.test(url)) window.location.assign(url);
  },
  exit: () => App.minimizeApp(),
  on(event, fn) {
    (listeners[event] ||= []).push(fn);
    if (event === 'shared' && heldShare) {
      const share = heldShare;
      heldShare = null;
      setTimeout(() => fn(share));
    }
  },
};
