/*
 * Slashtype for the browser, its background: connects the extension to the person's Slashtype library and keeps a copy
 * of the library in the extension's own storage, where the content script (content.js) reads the keywords.
 *
 * Connecting is the same pairing as Slashtype's Raycast extension and Alfred workflow (the website's /api/apps/pair):
 * the extension asks for a code, opens <site>/app/link/<code>, where the person signs up or signs in and connects this
 * browser, and takes its key from /api/apps/pair/poll. The key reads the library and can add to it, never change or
 * delete a snippet, and is turned off on the website's Keys page. `STORE` is the store this copy was built for
 * (build.mjs writes it), so the website counts each install for the place it came from.
 *
 * Adding (1.1.0): the toolbar window's form and the right-click "Save as a Slashtype snippet" on selected text both add
 * through POST /api/v1/snippets; the selection waits in storage as `draft` until the form saves it. The library's
 * `plan` (from GET /api/v1/snippets) lets the window show a free library how full it is and where the Personal library
 * lifts the limit.
 *
 * A rating (1.2.0): the content script counts, on this device only, each snippet it puts in (`used`, never sent). Once
 * it has been used RATE_AFTER times, and the site names this copy's store page (`store` from GET /api/v1/snippets,
 * apps/shared/data/browser-stores.ts, so only once that store has published it), the toolbar window asks once for a
 * rating there, offering nothing for it; either of its two links puts `rated` and it never asks again.
 */
const SITE = "https://slashtype.co";
const STORE = "chrome-web-store";
const SYNC_MINUTES = 30;
const MENU = "slashtype-save";
const RATE_AFTER = 20;
/** The stores' own hosts: a store page from the site is shown only when it is on one of them. */
const STORE_HOSTS = ["addons.mozilla.org", "microsoftedge.microsoft.com", "addons.opera.com", "chromewebstore.google.com"];
const api = globalThis.browser ?? globalThis.chrome;
const menus = api.contextMenus ?? api.menus;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A message in the browser's language (_locales), with $1 filled; English where a language has none. */
const t = (key, ...subs) => api.i18n?.getMessage(key, subs.map(String)) || key;

function form(fields) {
  return new URLSearchParams(fields);
}

async function startPairing({ open = true } = {}) {
  const response = await fetch(`${SITE}/api/apps/pair`, { method: "POST", body: form({ app: "browser", from: STORE }) });
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer?.code) {
    throw new Error(answer?.error === "busy" ? t("busy") : t("unreachable"));
  }
  const pairing = { code: answer.code, secret: answer.secret, url: answer.url, startedAt: Date.now() };
  await api.storage.local.set({ pairing, problem: null });
  await api.alarms.create("pair", { periodInMinutes: 0.5 });
  if (open) await api.tabs.create({ url: pairing.url });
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
  if (state === "ready" && answer.key) {
    await api.storage.local.set({ key: answer.key, connectedAt: Date.now(), problem: null });
    await api.storage.local.remove("pairing");
    await api.alarms.clear("pair");
    await sync();
    return "ready";
  }
  if (state === "expired" || state === "claimed" || state === "unknown") {
    await api.storage.local.remove("pairing");
    await api.alarms.clear("pair");
    return state;
  }
  return "waiting";
}

let pollingSoon = false;
async function pollSoon() {
  if (pollingSoon) return;
  pollingSoon = true;
  try {
    for (let i = 0; i < 8; i++) {
      await sleep(3000);
      if ((await poll()) !== "waiting") break;
    }
  } finally {
    pollingSoon = false;
  }
}

/** Fetches the library and keeps it; a key that was turned off disconnects this browser. */
async function sync() {
  const { key } = await api.storage.local.get("key");
  if (!key) return { ok: false, reason: "not_connected" };
  let response;
  try {
    response = await fetch(`${SITE}/api/v1/snippets?store=${encodeURIComponent(STORE)}`, { headers: { Authorization: `Bearer ${key}` }, cache: "no-store" });
  } catch {
    await api.storage.local.set({ problem: "offline" });
    return { ok: false, reason: "offline" };
  }
  if (response.status === 401) {
    await api.storage.local.remove(["key", "library", "syncedAt"]);
    await api.storage.local.set({ problem: "key_off" });
    return { ok: false, reason: "key_off" };
  }
  if (!response.ok) {
    await api.storage.local.set({ problem: "offline" });
    return { ok: false, reason: "offline" };
  }
  const answer = await response.json().catch(() => null);
  const snippets = (Array.isArray(answer?.snippets) ? answer.snippets : []).map((s) => ({
    keyword: String(s.keyword ?? ""),
    name: String(s.name ?? ""),
    text: String(s.text ?? ""),
  })).filter((s) => s.keyword);
  await api.storage.local.set({ library: { version: Number(answer?.version ?? 0), snippets }, plan: planOf(answer?.plan), listing: listingOf(answer?.store), syncedAt: Date.now(), problem: null });
  return { ok: true, count: snippets.length };
}

/** The library's plan as the site states it; an upgrade address is kept only when it is the site's own. */
function planOf(plan) {
  if (!plan || typeof plan !== "object") return null;
  const free = Number.isInteger(plan.free_snippets) && plan.free_snippets > 0 ? plan.free_snippets : null;
  const upgrade = typeof plan.upgrade === "string" && plan.upgrade.startsWith(`${SITE}/`) ? plan.upgrade : null;
  return { personal: plan.personal === true, freeSnippets: free, upgrade };
}

/** This copy's store page as the site names it, kept only when it is on a store's own host. */
function listingOf(store) {
  try {
    const url = new URL(String(store?.listing ?? ""));
    if (url.protocol !== "https:" || !STORE_HOSTS.includes(url.hostname) || typeof store.name !== "string") return null;
    return { name: store.name.slice(0, 60), url: url.toString() };
  } catch {
    return null;
  }
}

/** Adds one snippet to the library (never changes one that is there), then fetches the library again. */
async function addSnippet(fields) {
  const { key } = await api.storage.local.get("key");
  if (!key) return { ok: false, reason: "not_connected", error: t("connectFirst") };
  const body = { keyword: String(fields?.keyword ?? "").trim(), name: String(fields?.name ?? "").trim(), text: String(fields?.text ?? "") };
  let response;
  try {
    response = await fetch(`${SITE}/api/v1/snippets`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: "offline", error: t("unreachable") };
  }
  const answer = await response.json().catch(() => null);
  if (response.status === 401) {
    await api.storage.local.remove(["key", "library", "syncedAt", "plan"]);
    await api.storage.local.set({ problem: "key_off" });
    return { ok: false, reason: "key_off", error: t("keyOffShort") };
  }
  if (response.ok) {
    await api.storage.local.remove("draft");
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
 * when it arrives. A browser that cannot open its toolbar window from here gets the same page in a window of its own.
 */
function saveSelection(info) {
  const text = String(info?.selectionText ?? "").slice(0, 20000);
  if (!text.trim()) return;
  const saved = api.storage.local.set({ draft: { text, at: Date.now() } });
  let opened;
  try {
    opened = api.action.openPopup();
  } catch (error) {
    opened = Promise.reject(error);
  }
  Promise.resolve(opened).catch(async () => {
    await saved;
    await api.windows.create({ url: api.runtime.getURL("popup.html?add=1"), type: "popup", width: 400, height: 620 });
  });
}

async function disconnect() {
  await api.storage.local.remove(["key", "library", "syncedAt", "pairing", "connectedAt", "plan", "draft", "listing"]);
  await api.storage.local.set({ problem: null });
  await api.alarms.clear("pair");
}

async function status() {
  const s = await api.storage.local.get(["key", "pairing", "library", "syncedAt", "problem", "expand", "plan", "draft", "listing", "used", "rated"]);
  return {
    connected: Boolean(s.key),
    pairing: s.pairing ? { code: s.pairing.code, url: s.pairing.url, startedAt: s.pairing.startedAt } : null,
    count: s.library?.snippets?.length ?? 0,
    syncedAt: s.syncedAt ?? null,
    problem: s.problem ?? null,
    expand: s.expand !== false,
    plan: s.plan ?? null,
    draft: s.draft && Date.now() - s.draft.at < 10 * 60 * 1000 ? s.draft.text : null,
    rate: s.key && s.listing && !s.rated && (Number(s.used) || 0) >= RATE_AFTER ? s.listing : null,
    store: STORE,
    site: SITE,
  };
}

function fromThisExtension(sender) {
  // The extension's own pages (its toolbar window, also when it is opened in a tab); a content script's sender is the
  // web page it runs in, never one of these.
  return sender?.id === api.runtime.id && typeof sender?.url === "string" && sender.url.startsWith(api.runtime.getURL(""));
}

function fromConnectPage(sender) {
  try {
    const url = new URL(sender?.url ?? "");
    return url.origin === SITE && url.pathname.startsWith("/app/link/");
  } catch {
    return false;
  }
}

async function handle(message, sender) {
  const type = message?.type;
  if (type === "slashtype:poll") return fromConnectPage(sender) ? { state: await poll() } : null;
  if (!fromThisExtension(sender)) return null;
  switch (type) {
    case "slashtype:status": return status();
    case "slashtype:connect": {
      const { pairing } = await api.storage.local.get("pairing");
      if (pairing && Date.now() - pairing.startedAt < 18 * 60 * 1000 && !message.fresh) {
        await api.tabs.create({ url: pairing.url });
        void pollSoon();
        return status();
      }
      await startPairing({ open: true });
      return status();
    }
    case "slashtype:sync": {
      if ((await api.storage.local.get("pairing")).pairing) await poll();
      await sync();
      return status();
    }
    case "slashtype:disconnect": await disconnect(); return status();
    case "slashtype:add": return addSnippet(message.snippet);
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

api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "sync") void sync();
  if (alarm.name === "pair") void poll();
});

api.runtime.onInstalled.addListener(async (details) => {
  await api.alarms.create("sync", { periodInMinutes: SYNC_MINUTES });
  if (details.reason !== "install") {
    void sync();
    return;
  }
  await api.storage.local.set({ expand: true });
  try {
    await startPairing({ open: true });
  } catch {
    await api.tabs.create({ url: `${SITE}/browser-extension?installed=1&utm_source=${STORE}` });
  }
});

api.runtime.onStartup.addListener(async () => {
  if (!(await api.alarms.get("sync"))) await api.alarms.create("sync", { periodInMinutes: SYNC_MINUTES });
  void sync();
});
