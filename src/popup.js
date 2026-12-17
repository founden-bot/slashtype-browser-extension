/* The toolbar button's window: connect this browser to a Slashtype library, search it and put a snippet into the
 * field you were typing in, add a snippet (also text selected on a page, through the right-click entry), see how full a
 * free library is, turn typing expansion on or off. background.js does the connecting, adding and syncing. */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const R = globalThis.SlashtypeRules;
  const $ = (id) => document.getElementById(id);
  const sections = ["connect", "pairing", "library", "add"];
  const openedToAdd = new URLSearchParams(location.search).has("add");
  let snippets = [];
  let shown = [];
  let selected = 0;
  let current = null;

  const send = (type, extra = {}) => api.runtime.sendMessage({ type, ...extra });

  /** A message in the browser's language (_locales), with $1, $2 filled; English where a language has none. */
  const t = (key, ...subs) => api.i18n?.getMessage(key, subs.map(String)) || key;

  /** A message whose $1, $2 are nodes (a link, a code sample), as the nodes and the text around them. */
  function parts(key, ...nodes) {
    const marked = t(key, ...nodes.map((_, i) => `\u0001${i}\u0001`));
    return marked.split(/\u0001(\d)\u0001/).map((piece, i) => (i % 2 ? nodes[Number(piece)] : piece)).filter((piece) => piece !== "");
  }

  /** The window's own words, from data-i18n (text), data-i18n-placeholder, -title and -aria-label. */
  function translate() {
    document.documentElement.lang = (api.i18n?.getMessage("@@ui_locale") || "en").replace("_", "-");
    for (const el of document.querySelectorAll("[data-i18n]")) {
      const code = el.querySelector("code");
      el.replaceChildren(...(code ? parts(el.dataset.i18n, code) : [t(el.dataset.i18n)]));
    }
    for (const [attr, name] of [["i18nPlaceholder", "placeholder"], ["i18nTitle", "title"], ["i18nAriaLabel", "aria-label"]]) {
      for (const el of document.querySelectorAll(`[data-${attr.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`)) el.setAttribute(name, t(el.dataset[attr]));
    }
  }
  translate();

  function show(id) {
    for (const s of sections) $(s).hidden = s !== id;
  }

  function utm(path) {
    return `${current?.site ?? "https://slashtype.co"}${path}${path.includes("?") ? "&" : "?"}utm_source=${current?.store ?? "browser"}`;
  }

  /** A page of the site, from the extension, with where the visit came from (the store, and which line of this window). */
  function fromHere(url, campaign) {
    const u = new URL(url);
    u.searchParams.set("utm_source", current?.store ?? "browser");
    u.searchParams.set("utm_medium", "extension");
    u.searchParams.set("utm_campaign", campaign);
    return u.toString();
  }

  function link(text, href) {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = text;
    return a;
  }

  /** How full a free library is, and where the Personal library lifts the limit. Nothing for the full library. */
  function renderPlan() {
    const plan = current?.plan;
    const line = $("plan");
    const free = plan && !plan.personal ? plan.freeSnippets : null;
    line.hidden = !free;
    if (!free) return;
    const full = snippets.length >= free;
    line.classList.toggle("full", full);
    const upgrade = plan.upgrade ? link(full ? t("planGetUnlimited") : t("planUnlimited"), fromHere(plan.upgrade, full ? "library-full" : "plan-line")) : null;
    line.replaceChildren(
      `${full ? t("planFull", free) : t("planCount", snippets.length, free)} `,
      ...(upgrade ? [upgrade] : []),
    );
  }

  /** After real use, one line asking for a rating in the store this copy came from, offering nothing for it; either
   *  link ends it for good on this device. */
  function renderRate() {
    const rate = current?.rate;
    const line = $("rate");
    line.hidden = !rate;
    if (!rate) return;
    const done = () => {
      line.hidden = true;
      void api.storage.local.set({ rated: true });
    };
    const go = link(t("rateLink", rate.name), rate.url);
    go.addEventListener("click", done);
    const no = document.createElement("button");
    no.type = "button";
    no.className = "link";
    no.textContent = t("rateNo");
    no.addEventListener("click", done);
    line.replaceChildren(`${t("rateAsk")} `, go, " ", no);
  }

  function ago(ms) {
    const minutes = Math.round((Date.now() - ms) / 60000);
    if (minutes < 1) return t("syncedNow");
    if (minutes < 60) return t("syncedMinutes", minutes);
    const hours = Math.round(minutes / 60);
    return hours < 24 ? t("syncedHours", hours) : t("syncedDays", Math.round(hours / 24));
  }

  function oneLine(text) {
    return String(text).replace(/\s+/g, " ").trim().slice(0, 90);
  }

  function renderList() {
    const q = $("search").value.trim().toLowerCase();
    shown = !q ? snippets : snippets.filter((s) => s.keyword.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || s.text.toLowerCase().includes(q));
    shown = [...shown].sort((a, b) => {
      if (!q) return a.keyword.localeCompare(b.keyword);
      const ak = a.keyword.toLowerCase().startsWith(q) ? 0 : 1;
      const bk = b.keyword.toLowerCase().startsWith(q) ? 0 : 1;
      return ak - bk || a.keyword.localeCompare(b.keyword);
    }).slice(0, 60);
    selected = Math.min(selected, Math.max(0, shown.length - 1));
    const list = $("results");
    list.replaceChildren(...shown.map((s, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(i === selected));
      const kw = document.createElement("span");
      kw.className = "kw";
      kw.textContent = s.keyword;
      const what = document.createElement("span");
      what.className = "what";
      what.textContent = s.name || oneLine(s.text);
      li.append(kw, what);
      li.addEventListener("click", () => void choose(s));
      return li;
    }));
    const empty = $("empty");
    empty.hidden = shown.length > 0;
    if (!snippets.length) {
      const note = document.createElement("p");
      note.className = "small";
      note.textContent = t("emptyLibrary");
      const first = document.createElement("button");
      first.type = "button";
      first.textContent = t("addFirst");
      first.addEventListener("click", () => openAdd(""));
      empty.replaceChildren(note, first);
    } else {
      const note = document.createElement("p");
      note.className = "small";
      note.textContent = t("noMatch");
      empty.replaceChildren(note);
    }
    renderPlan();
  }

  function openAdd(text) {
    show("add");
    $("add-problem").hidden = true;
    $("add-keyword").value = $("add-keyword").value || "/";
    if (text) $("add-text").value = text;
    $("add-save").disabled = false;
    const keyword = $("add-keyword");
    keyword.focus();
    keyword.setSelectionRange(keyword.value.length, keyword.value.length);
  }

  function closeAdd() {
    $("add-form").reset();
    void send("slashtype:forget-draft");
    show("library");
    $("search").focus();
  }

  async function saveAdd(event) {
    event.preventDefault();
    const problem = $("add-problem");
    problem.hidden = true;
    const snippet = { keyword: $("add-keyword").value.trim(), name: $("add-name").value.trim(), text: $("add-text").value };
    if (!snippet.keyword || snippet.keyword === "/") {
      problem.textContent = t("needKeyword");
      problem.hidden = false;
      $("add-keyword").focus();
      return;
    }
    if (!snippet.text.trim()) {
      problem.textContent = t("needText");
      problem.hidden = false;
      $("add-text").focus();
      return;
    }
    $("add-save").disabled = true;
    let answer;
    try {
      answer = await send("slashtype:add", { snippet });
    } catch (error) {
      answer = { ok: false, error: String(error?.message ?? error) };
    }
    $("add-save").disabled = false;
    if (answer?.ok) {
      $("add-form").reset();
      if (openedToAdd) {
        window.close();
        return;
      }
      show("library");
      await render(await send("slashtype:status"));
      $("copied").textContent = t("saved", answer.keyword);
      $("copied").hidden = false;
      return;
    }
    if (answer?.reason === "limit") {
      const free = current?.plan?.freeSnippets;
      problem.replaceChildren(
        `${free ? t("addFullCount", free) : t("addFull")} `,
        ...(answer.upgrade ? [link(t("planGetUnlimited"), fromHere(answer.upgrade, "add-limit"))] : []),
      );
    } else if (answer?.reason === "key_off") {
      await render(await send("slashtype:status"));
      return;
    } else {
      problem.textContent = answer?.error ?? t("couldNotSave");
    }
    problem.hidden = false;
  }

  async function choose(snippet) {
    $("copied").hidden = true;
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      const answer = tab?.id != null ? await api.tabs.sendMessage(tab.id, { type: "slashtype:insert", keyword: snippet.keyword }).catch(() => null) : null;
      if (answer?.inserted) {
        window.close();
        return;
      }
    } catch {
      // no page to put it in: copy it instead
    }
    const filled = R.fill(snippet.text);
    try {
      await navigator.clipboard.writeText(filled.text);
      $("copied").textContent = t("copied", snippet.keyword);
    } catch {
      $("copied").textContent = t("clickFirst");
    }
    $("copied").hidden = false;
  }

  async function render(status) {
    current = status;
    if (!status || status.error) {
      show("connect");
      $("connect-problem").textContent = status?.error ?? t("couldNotStart");
      $("connect-problem").hidden = false;
      return;
    }
    if (status.connected) {
      const adding = !$("add").hidden;
      show(adding ? "add" : "library");
      const stored = await api.storage.local.get("library");
      snippets = Array.isArray(stored.library?.snippets) ? stored.library.snippets : [];
      $("expand").checked = status.expand;
      $("synced").textContent = status.problem === "offline" ? t("syncFailed") : status.syncedAt ? ago(status.syncedAt) : t("notSynced");
      $("edit").href = utm("/app");
      renderList();
      renderRate();
      if (adding) return;
      if (status.draft || openedToAdd) openAdd(status.draft ?? "");
      else $("search").focus();
      return;
    }
    if (status.pairing) {
      show("pairing");
      $("pairing-code").textContent = status.pairing.code;
      return;
    }
    show("connect");
    const problem = $("connect-problem");
    problem.hidden = status.problem !== "key_off";
    problem.textContent = t("keyOff");
  }

  async function act(type, extra) {
    try {
      await render(await send(type, extra));
    } catch (error) {
      await render({ error: String(error?.message ?? error) });
    }
  }

  $("connect-button").addEventListener("click", () => void act("slashtype:connect"));
  $("pairing-open").addEventListener("click", () => void act("slashtype:connect"));
  $("pairing-restart").addEventListener("click", () => void act("slashtype:connect", { fresh: true }));
  $("pairing-check").addEventListener("click", () => void act("slashtype:sync"));
  $("sync").addEventListener("click", () => {
    $("synced").textContent = t("syncing");
    void act("slashtype:sync");
  });
  $("disconnect").addEventListener("click", () => void act("slashtype:disconnect"));
  $("expand").addEventListener("change", (event) => void api.storage.local.set({ expand: event.target.checked }));
  $("add-open").addEventListener("click", () => openAdd(""));
  $("add-cancel").addEventListener("click", () => {
    if (openedToAdd) window.close();
    else closeAdd();
  });
  $("add-form").addEventListener("submit", (event) => void saveAdd(event));
  $("add-form").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      $("add-cancel").click();
    }
  });
  // Text chosen with the right-click entry while this window opens arrives a moment later.
  api.storage.onChanged.addListener((changes, area) => {
    const text = changes.draft?.newValue?.text;
    if (area === "local" && text && current?.connected && $("add").hidden) openAdd(text);
  });
  $("search").addEventListener("input", () => {
    selected = 0;
    renderList();
  });
  $("search").addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selected = Math.max(0, Math.min(shown.length - 1, selected + (event.key === "ArrowDown" ? 1 : -1)));
      renderList();
      $("results").children[selected]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && shown[selected]) {
      event.preventDefault();
      void choose(shown[selected]);
    }
  });

  void act("slashtype:status").then(async () => {
    // A library older than a few minutes is fetched again while the window is open.
    if (current?.connected && (!current.syncedAt || Date.now() - current.syncedAt > 5 * 60 * 1000)) await act("slashtype:sync");
    else if (current?.pairing) await act("slashtype:sync");
  });
})();
