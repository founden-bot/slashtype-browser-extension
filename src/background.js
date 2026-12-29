(() => {
// import-parts.ts
const part0 = (() => {
const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_SELECTION_ROWS = exports.MAX_MERGE_ROWS = exports.MAX_IMPORT_FILES = exports.IMPORT_MAX_ROWS = exports.IMPORT_MAX_BYTES = void 0;
exports.importBatches = importBatches;
exports.importParts = importParts;
exports.IMPORT_MAX_BYTES = 1_000_000;
exports.IMPORT_MAX_ROWS = 1000;
exports.MAX_IMPORT_FILES = 10;
exports.MAX_MERGE_ROWS = 2 * exports.IMPORT_MAX_ROWS;
exports.MAX_SELECTION_ROWS = exports.MAX_MERGE_ROWS + (exports.MAX_IMPORT_FILES - 1) * exports.IMPORT_MAX_ROWS;
function importBatches(rows) {
    const encoder = new TextEncoder();
    const parts = [];
    let size = 2;
    let entries = [];
    function finish() {
        if (entries.length)
            parts.push(entries);
        entries = [];
        size = 2;
    }
    for (const row of rows) {
        const json = JSON.stringify(row);
        const length = encoder.encode(json).byteLength;
        if (entries.length >= exports.IMPORT_MAX_ROWS || size + length + Number(entries.length > 0) > exports.IMPORT_MAX_BYTES)
            finish();
        size += length + Number(entries.length > 0);
        entries.push(row);
    }
    finish();
    return parts;
}
function importParts(rows, base = "converted-snippets") {
    const parts = importBatches(rows);
    const encoder = new TextEncoder();
    return parts.map((batch, index) => ({
        bytes: encoder.encode(JSON.stringify(batch)),
        type: "application/json",
        fileName: `${base}${parts.length === 1 ? "" : `-${index + 1}`}.json`,
    }));
}

return exports;
})();
globalThis.SlashtypeParts = Object.assign({}, part0);
})();
/*
 * Slashtype for the browser, its background: keeps the person's snippets where the content script (content.js) reads
 * them, and connects the extension to a Slashtype library when the person wants one.
 *
 * Without an account (from 1.3.0): the extension works from the moment it is added, with up to OWN_LIMIT snippets kept
 * in this browser's own extension storage (`own`) and sent nowhere. A few ready-made ones (`starter`, in the browser's
 * language) are there to try, and the extension's own welcome page opens once. The person changes and deletes their own
 * snippets in the toolbar window.
 *
 * With a library: connecting is the same pairing as Slashtype's Raycast extension and Alfred workflow (the website's
 * /api/apps/pair): the extension asks for a code, opens <site>/app/link/<code>, where the person signs up or signs in
 * and connects this browser, and takes its key from /api/apps/pair/poll. The key reads the library and can add to it,
 * never change or delete a snippet, and is turned off on the website's Keys page. The snippets the person made here are
 * then added to the library (moveOwn): each one the library takes leaves `own`; one it does not take (its keyword is
 * there already, or a free library is full) stays here and goes on working, so connecting never loses a snippet.
 * Ready-made ones nobody changed are not sent. `STORE` is the store this copy was built for (build.mjs writes it), so
 * the website counts each connected install for the place it came from.
 *
 * What the pages type is always `library`: the connected library's snippets (`remote`) and beside them the ones kept
 * here whose keyword it does not have (publish()).
 *
 * Adding: the toolbar window's form and the right-click "Save as a Slashtype snippet" on selected text; the selection
 * waits in storage as `draft` until the form saves it. The library's `plan` (from GET /api/v1/snippets) lets the window
 * show a free library how full it is and where the Personal library lifts the limit.
 *
 * A rating (1.2.0): the content script counts, on this device only, each snippet it puts in (`used`, never sent). Once
 * it has been used RATE_AFTER times the toolbar window asks once for a rating on this copy's store page (RATE_AT),
 * offering nothing for it; either of its two links puts `rated` and it never asks again.
 *
 * Thunderbird (1.5.0) runs the same code in its mail editor: there are no web pages to type in, so content.js goes into
 * the windows a mail is written in (`api.scripting.compose`, which only Thunderbird has), and a page of the website opens
 * in the person's own browser (openPage).
 */
const SITE = "https://slashtype.co";
const STORE = "github-slashtype-browser-extension";
const SYNC_MINUTES = 30;
const MENU = "slashtype-save";
const RATE_AFTER = 20;
/** How many snippets this browser keeps without an account: as many as a free library holds. */
const OWN_LIMIT = 20;
/** The same limits as the website's (apps/app/src/lib/slashtype/keywords.ts). */
const KEYWORD_MAX = 64;
const TEXT_MAX = 100000;
/** The one page of the website that hands snippets over: it reads another app's file in the tab, and adds them here when
 *  the person presses its button (content.js). What goes over OWN_LIMIT waits here until a library with room takes it. */
const IMPORT_PAGE = "/import-snippets";
const WAITING_MAX = 3000;
const api = globalThis.browser ?? globalThis.chrome;
/** Where each store takes a rating: its own page of this extension (Opera has none until it has published it). */
const RATE_AT = {
  "chrome-web-store": { name: "Chrome Web Store", url: `https://chromewebstore.google.com/detail/${api.runtime.id}/reviews` },
  "edge-addons": { name: "Microsoft Edge Add-ons", url: `https://microsoftedge.microsoft.com/addons/detail/${api.runtime.id}` },
  "firefox-addons": { name: "Firefox Add-ons", url: "https://addons.mozilla.org/addon/slashtype-text-expander/" },
  "thunderbird-addons": { name: "Thunderbird Add-ons", url: "https://addons.thunderbird.net/thunderbird/addon/slashtype/" },
};
const menus = api.contextMenus ?? api.menus;
/** Whether this is a mail program: its windows for writing a mail are what the snippets are typed in. */
const inMail = Boolean(api.scripting?.compose);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A page of the website: a tab here, or from a mail program the person's own browser, where they may be signed in. */
const openPage = (url) => (inMail ? api.windows.openDefaultBrowser(url) : api.tabs.create({ url }));
/** A message in the browser's language (_locales), with $1 filled; English where a language has none. */
const t = (key, ...subs) => api.i18n?.getMessage(key, subs.map(String)) || key;

// -----------------------------------------------------------------------------------------------------------------
// The snippets kept in this browser
// -----------------------------------------------------------------------------------------------------------------

async function own() {
  const { own: list } = await api.storage.local.get("own");
  return Array.isArray(list) ? list : [];
}

/** The one list the pages type from, including snippets kept here beside a connected library. */
function typedLibrary(key, remote, kept) {
  const theirs = key && Array.isArray(remote?.snippets) ? remote.snippets : [];
  const taken = new Set(theirs.map((s) => s.keyword));
  const here = kept.filter((s) => !taken.has(s.keyword) && !(key && s.starter)).map((s) => ({ ...s, here: true }));
  return { version: Number(remote?.version ?? 0), snippets: [...theirs, ...here] };
}

async function publish() {
  const { key, remote } = await api.storage.local.get(["key", "remote"]);
  if (key && !remote) return; // connected, and the library has not arrived yet: what is there goes on typing
  await api.storage.local.set({ library: typedLibrary(key, remote, await own()) });
}

/** The ready-made snippets of a new install, in the browser's language: something to type before any is made. */
function starters() {
  return [1, 2, 3].map((n) => ({ keyword: t(`starter${n}Keyword`), name: t(`starter${n}Name`), text: t(`starter${n}Text`), starter: true }));
}

// Local edits, connection changes and network results share one write queue.
// Network requests never hold it, so Disconnect works even when a server is slow.
let writes = Promise.resolve();
function commit(change) {
  const next = writes.then(change);
  writes = next.catch(() => {});
  return next;
}
let pairingRequest = 0;
let reading = 0;
function changeOwn(change) {
  return commit(async () => {
    const answer = await change(await own());
    if (answer?.list) {
      await api.storage.local.set({ own: answer.list });
      await publish();
    }
    return answer?.result ?? null;
  });
}

/** Keeps a snippet in this browser: a new one, or in place of the one with keyword `was`. */
async function saveOwn(fields, was) {
  const snippet = { keyword: String(fields?.keyword ?? "").trim(), name: String(fields?.name ?? "").trim().slice(0, 200), text: String(fields?.text ?? "") };
  if (/\s/u.test(snippet.keyword)) return { ok: false, reason: "invalid", error: t("keywordSpaces") };
  if (snippet.keyword.length < 2 || snippet.keyword.length > KEYWORD_MAX) return { ok: false, reason: "invalid", error: t("needKeyword") };
  if (!snippet.text || snippet.text.length > TEXT_MAX) return { ok: false, reason: "invalid", error: t("needText") };
  const { key, remote } = await api.storage.local.get(["key", "remote"]);
  const inLibrary = Boolean(key) && (remote?.snippets ?? []).some((s) => s.keyword === snippet.keyword);
  return changeOwn((list) => {
    const at = was ? list.findIndex((s) => s.keyword === was) : -1;
    if (inLibrary || list.some((s, i) => i !== at && s.keyword === snippet.keyword)) {
      return { result: { ok: false, reason: "exists", error: t("exists", snippet.keyword) } };
    }
    if (at < 0 && list.length >= OWN_LIMIT) return { result: { ok: false, reason: "limit", upgrade: `${SITE}/pricing` } };
    const next = at < 0 ? [...list, snippet] : list.map((s, i) => (i === at ? snippet : s));
    return { list: next, result: { ok: true, keyword: snippet.keyword } };
  });
}

function deleteOwn(keyword) {
  return changeOwn((list) => ({ list: list.filter((s) => s.keyword !== keyword), result: { ok: true } }));
}

/** Adds the snippets made in this browser to the connected library, as far as it has room; what it takes leaves `own`.
 *  Answers how many it took. */
async function moveOwn(expected) {
  const { key, remote, plan } = await api.storage.local.get(["key", "remote", "plan"]);
  if (!key || key !== expected || !remote) return 0;
  const taken = new Set(remote.snippets.map((s) => s.keyword));
  const room = plan && !plan.personal && plan.freeSnippets ? plan.freeSnippets - remote.snippets.length : Infinity;
  let moved = 0;
  for (const s of (await own()).filter((x) => !x.starter && !taken.has(x.keyword))) {
    if (moved >= room || (await api.storage.local.get("key")).key !== key) break;
    const response = await post(key, s).catch(() => null);
    if (!response || (!response.ok && response.status !== 400 && response.status !== 409)) break;
    if (!response.ok) continue;
    moved++;
    // Keep the accepted reply available even if the full read after the last upload fails.
    // Move only the exact copy the server confirmed, never an edit made while it was sending.
    const added = (await response.json().catch(() => null))?.added;
    const matches = x => x?.keyword === s.keyword && x.text === s.text && x.name === s.name;
    if (!matches(added)) continue;
    await commit(async () => {
      const current = await api.storage.local.get(["key", "remote", "own"]);
      if (current.key !== key || !current.remote || !current.own?.some(matches)) return;
      const stored = current.remote.snippets.find(x => x.keyword === s.keyword);
      if (stored && !matches(stored)) return;
      const next = stored ? current.remote : {
        ...current.remote, snippets: [...current.remote.snippets, { keyword: s.keyword, name: s.name, text: s.text }],
      };
      const kept = current.own.filter(x => !matches(x));
      ++reading; // A read started before this upload was accepted could leave the reply out.
      await api.storage.local.set({ remote: next, own: kept, library: typedLibrary(key, next, kept) });
    });
  }
  return moved;
}

// The local review sees keywords and capacity only. Recheck them in the write queue so a second tab,
// a new connection or an edit to a sample cannot invalidate a person's choices during review.
function importState({ own = [], waiting = [], key, pairing }) {
  return {
    connected: Boolean(key || pairing), limit: OWN_LIMIT, capacity: WAITING_MAX - waiting.length,
    kept: own.map(s => [s.keyword, Boolean(s.starter)]), pending: waiting.map(s => s.keyword),
  };
}
const importStorage = () => api.storage.local.get(["key", "pairing", "own", "waiting"]);

function bringIn(list, review = null) {
  if (!Array.isArray(list) || !list.length || list.length > WAITING_MAX) return { ok: false, reason: "invalid" };
  const rows = list.map((s) => ({
    keyword: String(s?.keyword ?? "").trim(), name: String(s?.name ?? "").trim(), text: String(s?.text ?? "").replace(/\r\n?/g, "\n"),
  }));
  if (rows.some(s => s.keyword.length < 2 || s.keyword.length > KEYWORD_MAX || /\s/u.test(s.keyword) || !s.text || s.text.length > TEXT_MAX || s.name.length > 200)) {
    return { ok: false, reason: "invalid" };
  }
  return commit(async () => {
    const stored = await importStorage();
    const state = importState(stored);
    if (state.connected) return { ok: false, reason: "connected" };
    if (review && JSON.stringify(review.state) !== JSON.stringify(state)) return { ok: false, reason: "changed" };
    const kept = (stored.own ?? []).filter(s => !review?.replace || !s.starter);
    const waiting = [...(stored.waiting ?? [])];
    const taken = new Set([...kept, ...waiting].map(s => s.keyword));
    const next = [...kept];
    let existing = 0;
    for (const s of rows) {
      if (taken.has(s.keyword)) { existing++; continue; }
      taken.add(s.keyword);
      (next.length < OWN_LIMIT ? next : waiting).push(s);
    }
    if (review && existing) return { ok: false, reason: "changed" };
    if (waiting.length > WAITING_MAX) return { ok: false, reason: "limit" };
    const library = typedLibrary(null, null, next);
    await api.storage.local.set({ own: next, waiting, library });
    return { ok: true, added: next.length - kept.length, existing, waiting: waiting.length, limit: OWN_LIMIT };
  });
}

const base64 = (text) => {
  let bytes = "";
  for (const b of new TextEncoder().encode(text)) bytes += String.fromCharCode(b);
  return btoa(bytes);
};

/** Sends what waits to the connected library, as far as it has room; what the library then holds stops waiting
 *  (fetchLibrary). Answers whether anything went. */
async function moveWaiting(expected) {
  const { key, remote, plan, waiting } = await api.storage.local.get(["key", "remote", "plan", "waiting"]);
  if (!key || key !== expected || !remote || !waiting?.length) return false;
  const room = plan && !plan.personal && plan.freeSnippets ? Math.max(0, plan.freeSnippets - remote.snippets.length) : Infinity;
  const taken = new Set(remote.snippets.map(s => s.keyword));
  // "label" tells the site this is plain JSON, so it leaves literal Raycast expressions alone.
  const rows = waiting.filter(s => !taken.has(s.keyword)).slice(0, room).map(s => ({ keyword: s.keyword, label: s.name, text: s.text }));
  let sent = false;
  for (const part of globalThis.SlashtypeParts.importBatches(rows)) {
    const latest = await api.storage.local.get(["key", "waiting"]);
    if (latest.key !== expected || !latest.waiting?.length) break;
    const pending = new Map(latest.waiting.map(s => [s.keyword, s]));
    if (part.some(s => pending.get(s.keyword)?.text !== s.text || pending.get(s.keyword)?.name !== s.label)) break;
    const response = await fetch(`${SITE}/api/v1/import`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: "slashtype.json", content: base64(JSON.stringify(part)) }),
    }).catch(() => null);
    const answer = response?.ok ? await response.json().catch(() => null) : null;
    if (!answer) break;
    sent ||= answer.added > 0;
    if (answer.leftOut > 0) break;
  }
  return sent;
}

function post(key, { keyword, name, text }) {
  return fetch(`${SITE}/api/v1/snippets`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ keyword, name, text }),
  });
}

// -----------------------------------------------------------------------------------------------------------------
// A connected library
// -----------------------------------------------------------------------------------------------------------------

function form(fields) {
  return new URLSearchParams(fields);
}

async function startPairing({ open = true } = {}) {
  const request = ++pairingRequest;
  await commit(() => api.storage.local.remove("pairing"));
  const response = await fetch(`${SITE}/api/apps/pair`, { method: "POST", body: form({ app: "browser", from: STORE }) });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.code) {
    throw new Error(answer?.error === "busy" ? t("busy") : t("unreachable"));
  }
  const pairing = { code: answer.code, secret: answer.secret, url: answer.url, startedAt: Date.now() };
  if (!await commit(async () => {
    if (request !== pairingRequest || (await api.storage.local.get("key")).key) return false;
    await api.storage.local.set({ pairing, problem: null });
    await api.alarms.create("pair", { periodInMinutes: 0.5 });
    return true;
  })) return null;
  if (open) await openPage(pairing.url);
  void pollSoon();
  return pairing;
}

let pollChain = Promise.resolve("none");

/** Asks once whether the person connected this browser yet; one ask at a time. */
function poll() {
  pollChain = pollChain.then(pollOnce, pollOnce);
  return pollChain;
}

async function pollOnce() {
  const { pairing } = await api.storage.local.get("pairing");
  if (!pairing) {
    await api.alarms.clear("pair");
    return "none";
  }
  let answer = null;
  try {
    const response = await fetch(`${SITE}/api/apps/pair/poll`, { method: "POST", body: form({ secret: pairing.secret }) });
    answer = await response.json().catch(() => null);
  } catch {
    return "waiting";
  }
  const state = answer?.state ?? "waiting";
  const ready = state === "ready" && answer.key;
  if (!ready && !["expired", "claimed", "unknown"].includes(state)) return "waiting";
  const applied = await commit(async () => {
    const active = await api.storage.local.get(["pairing", "key"]);
    if (active.key || active.pairing?.secret !== pairing.secret) return false;
    if (ready) {
      reading++;
      await api.storage.local.remove(["remote", "plan", "syncedAt"]);
      await api.storage.local.set({ key: answer.key, connectedAt: Date.now(), problem: null });
    }
    await api.storage.local.remove("pairing");
    await api.alarms.clear("pair");
    return true;
  });
  if (!applied) return "none";
  if (ready) await sync();
  return state;
}

let pollingSoon = false;
/** Asks every 3 seconds at first. In a browser the connect page itself asks on (content.js); a mail program's add-on does
 *  not see that page, so it asks for as long as signing up takes most people. */
async function pollSoon() {
  if (pollingSoon) return;
  pollingSoon = true;
  try {
    for (let i = 0; i < (inMail ? 60 : 8); i++) {
      await sleep(3000);
      if ((await poll()) !== "waiting") break;
    }
  } finally {
    pollingSoon = false;
  }
}

/** Fetches the library, adds to it what was made here before it was connected, and keeps it. */
async function sync() {
  const { key } = await api.storage.local.get("key");
  if (!key) return { ok: false, reason: "not_connected" };
  const answer = await fetchLibrary(key);
  if (!answer.ok) return answer;
  const moved = await moveOwn(key);
  const now = moved > 0 ? await fetchLibrary(key) : answer;
  return now.ok && (await moveWaiting(key)) ? fetchLibrary(key) : now;
}

async function fetchLibrary(key) {
  if ((await api.storage.local.get("key")).key !== key) return { ok: false, reason: "not_connected" };
  const request = ++reading;
  let response, answer;
  try {
    response = await fetch(`${SITE}/api/v1/snippets?store=${encodeURIComponent(STORE)}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
    if (response.ok) answer = await response.json();
  } catch {
    // Keep the last complete library when a connection fails or data is incomplete.
  }
  return commit(async () => {
    if (request !== reading || (await api.storage.local.get("key")).key !== key) return { ok: false, reason: "stale" };
    if (response?.status === 401) {
      await keyOff();
      return { ok: false, reason: "key_off" };
    }
    if (!Array.isArray(answer?.snippets) || !answer?.plan) {
      await api.storage.local.set({ problem: "offline" });
      return { ok: false, reason: "offline" };
    }
    const snippets = answer.snippets.map((s) => ({
      keyword: String(s.keyword ?? ""),
      name: String(s.name ?? ""),
      text: String(s.text ?? ""),
    })).filter((s) => s.keyword);
    await api.storage.local.set({ remote: { version: Number(answer.version ?? 0), snippets }, plan: planOf(answer.plan), syncedAt: Date.now(), problem: null });
    const { waiting } = await api.storage.local.get("waiting");
    if (waiting?.length) {
      const held = new Map(snippets.map(s => [s.keyword, s]));
      // The same keyword can stand for an unrelated reply on the other computer.
      const remaining = waiting.filter(s => held.get(s.keyword)?.text !== s.text || held.get(s.keyword)?.name !== s.name);
      if (remaining.length !== waiting.length) await api.storage.local.set({ waiting: remaining });
    }
    await publish();
    return { ok: true, count: snippets.length };
  });
}

/** The library's plan as the site states it; an upgrade address is kept only when it is the site's own. */
function planOf(plan) {
  if (!plan || typeof plan !== "object") return null;
  const free = Number.isInteger(plan.free_snippets) && plan.free_snippets > 0 ? plan.free_snippets : null;
  const upgrade = typeof plan.upgrade === "string" && plan.upgrade.startsWith(`${SITE}/`) ? plan.upgrade : null;
  return { personal: plan.personal === true, freeSnippets: free, upgrade };
}

/** The key was turned off on the website: the library leaves this browser, and what was made here stays. */
async function keyOff() {
  await api.storage.local.remove(["key", "remote", "syncedAt", "plan"]);
  await api.storage.local.set({ problem: "key_off" });
  await publish();
}

/** Adds one snippet: to the library this browser is connected to (never changing one that is there), else here. */
async function addSnippet(fields) {
  const { key } = await api.storage.local.get("key");
  if (!key) {
    const kept = await saveOwn(fields);
    if (kept?.ok) await api.storage.local.remove("draft");
    return kept;
  }
  const body = { keyword: String(fields?.keyword ?? "").trim(), name: String(fields?.name ?? "").trim(), text: String(fields?.text ?? "") };
  let response;
  try {
    response = await post(key, body);
  } catch {
    return { ok: false, reason: "offline", error: t("unreachable") };
  }
  const answer = await response.json().catch(() => null);
  const same = await commit(async () => {
    if ((await api.storage.local.get("key")).key !== key) return false;
    if (response.status === 401) await keyOff();
    if (response.ok) await api.storage.local.remove("draft");
    return true;
  });
  if (!same || response.status === 401) {
    return { ok: false, reason: "key_off", error: t("keyOffShort") };
  }
  if (response.ok) {
    await sync();
    return { ok: true, keyword: String(answer?.added?.keyword ?? body.keyword) };
  }
  if (answer?.reason === "limit") {
    const plan = (await api.storage.local.get("plan")).plan;
    return { ok: false, reason: "limit", upgrade: planOf({ ...plan, upgrade: answer.upgrade })?.upgrade ?? null };
  }
  // A keyword the library has is said in the browser's language; the site's own words for anything else it refuses.
  if (answer?.reason === "exists") return { ok: false, reason: "exists", error: t("exists", body.keyword) };
  return { ok: false, reason: answer?.reason ?? "error", error: String(answer?.error ?? t("couldNotSave")) };
}

/** The right-click entry on selected text. Made again each time the background starts, so it is there exactly once. */
async function makeMenu() {
  if (!menus) return;
  try {
    await menus.removeAll();
    menus.create({ id: MENU, title: t("menuSave"), contexts: ["selection"] });
  } catch {
    // a browser without the menu: the toolbar window's form still adds
  }
}

/**
 * Keeps the selected text as the form's draft and opens the toolbar window on it. The window is opened first, in the
 * click itself (Firefox opens it only from a user's action, before anything is waited for); the window takes the draft
 * when it arrives. A browser that cannot open its toolbar window from here gets the same page in a window of its own, and
 * so does Thunderbird, where the text can be selected in a window that has no toolbar button.
 */
function saveSelection(info) {
  const text = String(info?.selectionText ?? "").slice(0, 20000);
  if (!text.trim()) return;
  const saved = api.storage.local.set({ draft: { text, at: Date.now() } });
  let opened;
  try {
    opened = inMail ? Promise.reject(new Error("a window of its own")) : api.action.openPopup();
  } catch (error) {
    opened = Promise.reject(error);
  }
  Promise.resolve(opened).catch(async () => {
    await saved;
    await api.windows.create({ url: api.runtime.getURL("popup.html?add=1"), type: "popup", width: 400, height: 620 });
  });
}

/** Puts content.js into every window a mail is written in from now on. Asked for each time the background starts: a
 *  script that is registered already stays as it is. */
async function typeInMails() {
  if (!inMail) return;
  const known = await api.scripting.compose.getRegisteredScripts();
  if (!known.some((s) => s.id === "slashtype")) {
    await api.scripting.compose.registerScripts([{ id: "slashtype", js: ["rules.js", "content.js"], runAt: "document_idle" }]);
  }
}

/** The mails that were already being written when the add-on was added. */
async function typeInOpenMails() {
  for (const tab of await api.tabs.query({ type: "messageCompose" })) {
    await api.scripting.executeScript({ target: { tabId: tab.id }, files: ["rules.js", "content.js"] }).catch(() => {});
  }
}

/** The list of offers stands in the mail while it is open (content.js): it goes before Thunderbird takes the text. */
api.compose?.onBeforeSend.addListener(async (tab) => {
  await api.tabs.sendMessage(tab.id, { type: "slashtype:sending" }).catch(() => {});
});

function disconnect() {
  pairingRequest++;
  reading++;
  return commit(clearConnection);
}

async function clearConnection() {
  await api.storage.local.remove(["key", "remote", "syncedAt", "pairing", "connectedAt", "plan", "draft"]);
  await api.storage.local.set({ problem: null });
  await api.alarms.clear("pair");
  await publish();
}

async function status() {
  await writes;
  const s = await api.storage.local.get(["key", "pairing", "library", "remote", "syncedAt", "problem", "expand", "offer", "plan", "draft", "used", "rated", "own", "today", "waiting"]);
  return {
    connected: Boolean(s.key),
    pairing: s.pairing ? { code: s.pairing.code, url: s.pairing.url, startedAt: s.pairing.startedAt } : null,
    count: s.library?.snippets?.length ?? 0,
    remoteCount: s.remote?.snippets?.length ?? 0,
    kept: Array.isArray(s.own) ? s.own.length : 0,
    keptLimit: OWN_LIMIT,
    waiting: Array.isArray(s.waiting) ? s.waiting.length : 0,
    syncedAt: s.syncedAt ?? null,
    problem: s.problem ?? null,
    expand: s.expand !== false,
    offer: s.offer !== false,
    plan: s.plan ?? null,
    draft: s.draft && Date.now() - s.draft.at < 10 * 60 * 1000 ? s.draft.text : null,
    rate: !s.rated && (Number(s.used) || 0) >= RATE_AFTER ? RATE_AT[STORE] ?? null : null,
    // What it typed on the last day it was used (counted in content.js): the toolbar window shows it on that day.
    today: s.today ?? null,
    store: STORE,
    site: SITE,
  };
}

function fromThisExtension(sender) {
  // The extension's own pages (its toolbar window, also when it is opened in a tab); a content script's sender is the
  // web page it runs in, never one of these.
  return sender?.id === api.runtime.id && typeof sender?.url === "string" && sender.url.startsWith(api.runtime.getURL(""));
}

/** Whether a page of the website asks, and which one: `path` says whether its path is the one. */
function fromSite(sender, path) {
  try {
    const url = new URL(sender?.url ?? "");
    return url.origin === SITE && path(url.pathname);
  } catch {
    return false;
  }
}

async function handle(message, sender) {
  const type = message?.type;
  if (type === "slashtype:poll") return fromSite(sender, (path) => path.startsWith("/app/link/")) ? { state: await poll() } : null;
  // The website's importer: it hears whether a library is connected and how many more fit here, and can add. Nothing else.
  if (type === "slashtype:room" || type === "slashtype:bring") {
    if (!fromSite(sender, (path) => path === IMPORT_PAGE)) return null;
    if (type === "slashtype:bring") return bringIn(message.snippets);
    const now = await status();
    return { connected: now.connected, room: Math.max(0, OWN_LIMIT - now.kept), limit: OWN_LIMIT };
  }
  // A snippet with {clipboard} is going into a mail (content.js, only in Thunderbird, which has the permission for it).
  if (type === "slashtype:clipboard" && inMail && sender?.tab?.type === "messageCompose") return { text: await navigator.clipboard.readText().catch(() => "") };
  if (!fromThisExtension(sender)) return null;
  switch (type) {
    case "slashtype:drop-pending":
    case "slashtype:review":
    case "slashtype:quicktext": {
      if (!inMail || sender.url !== api.runtime.getURL("quicktext.html")) return null;
      if (type === "slashtype:drop-pending") return commit(async () => {
        const { waiting = [] } = await importStorage();
        const row = message.snippet;
        const next = waiting.filter(s => s.keyword !== row.keyword || s.name !== row.name || s.text !== row.text);
        await api.storage.local.set({ waiting: next });
        return { ok: true };
      });
      if (type === "slashtype:review") return importState(await importStorage());
      return message.review?.state ? bringIn(message.snippets, message.review) : null;
    }
    case "slashtype:status": return status();
    case "slashtype:connect": {
      const { pairing } = await api.storage.local.get("pairing");
      if (pairing && Date.now() - pairing.startedAt < 18 * 60 * 1000 && !message.fresh) {
        await openPage(pairing.url);
        void pollSoon();
        return status();
      }
      await startPairing({ open: true });
      return status();
    }
    case "slashtype:sync": {
      if ((await api.storage.local.get("pairing")).pairing) await poll();
      else await sync();
      return status();
    }
    case "slashtype:disconnect": await disconnect(); return status();
    case "slashtype:add": return addSnippet(message.snippet);
    case "slashtype:change": return saveOwn(message.snippet, String(message.was ?? ""));
    case "slashtype:delete": return deleteOwn(String(message.keyword ?? ""));
    case "slashtype:open": {
      if (String(message.url).startsWith("https://")) await openPage(String(message.url));
      return status();
    }
    case "slashtype:forget-waiting": await commit(() => api.storage.local.remove("waiting")); return status();
    case "slashtype:forget-draft": await api.storage.local.remove("draft"); return status();
    default: return null;
  }
}

api.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handle(message, sender).then(sendResponse, (error) => sendResponse({ error: String(error?.message ?? error) }));
  return true;
});

menus?.onClicked.addListener((info) => {
  if (info.menuItemId === MENU) saveSelection(info);
});
void makeMenu();
void typeInMails();

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "sync") void sync();
  if (alarm.name === "pair") void poll();
});

api.runtime.onInstalled.addListener(async (details) => {
  await api.alarms.create("sync", { periodInMinutes: SYNC_MINUTES });
  const stored = await api.storage.local.get(["own", "key"]);
  // A new install, and a copy of 1.2.0 or earlier that was never connected (it did nothing until then).
  if (!Array.isArray(stored.own)) await api.storage.local.set({ own: stored.key ? [] : starters() });
  if (details.reason === "install") {
    await publish();
    if (inMail) await typeInOpenMails();
    await api.tabs.create({ url: api.runtime.getURL("welcome.html") });
    return;
  }
  if (stored.key) void sync();
  else await publish();
});

api.runtime.onStartup.addListener(async () => {
  if (!(await api.alarms.get("sync"))) await api.alarms.create("sync", { periodInMinutes: SYNC_MINUTES });
  void sync();
});
