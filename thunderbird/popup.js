/* The toolbar button's window: search the snippets and put one into the field you were typing in, add one (also text
 * selected on a page, through the right-click entry), change or delete the ones kept in this browser, connect a
 * Slashtype library, see how full a free one is, turn typing expansion and the list of offers on or off.
 * background.js does the keeping, connecting, adding and syncing. */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const R = globalThis.SlashtypeRules;
  const { t, parts, translate } = globalThis.SlashtypeWords;
  const $ = (id) => document.getElementById(id);
  const sections = ["pairing", "library", "add"];
  const openedToAdd = new URLSearchParams(location.search).has("add");
  let snippets = [];
  let shown = [];
  let selected = 0;
  let current = null;
  /** The keyword of the snippet being changed, or null while the form adds a new one. */
  let changing = null;

  const send = (type, extra = {}) => api.runtime.sendMessage({ type, ...extra });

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

  // In a mail program a link opens in the person's own browser (background.js, openPage), not in a tab of the program.
  const mail = Boolean(api.windows?.openDefaultBrowser);
  if (mail) {
    $("bring").textContent = t("qtImport");
    $("bring").href = api.runtime.getURL("quicktext.html");
    $("bring").addEventListener("click", openImport);
    document.addEventListener("click", (event) => {
      const a = event.target.closest?.("a[href^='https:']");
      if (!a) return;
      event.preventDefault();
      void send("slashtype:open", { url: a.href }).then(() => window.close());
    });
  }

  function openImport(event) {
    event.preventDefault();
    void api.tabs.create({ url: api.runtime.getURL("quicktext.html") }).then(() => window.close());
  }

  function link(text, href) {
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = text;
    return a;
  }

  /** What a person has here: a connected library's plan, or as many snippets as this browser keeps without one. */
  function planNow() {
    if (current?.connected) return current.plan;
    return { personal: false, freeSnippets: current?.keptLimit ?? null, upgrade: `${current?.site}/pricing` };
  }

  /** How full a free library is, and where the Personal library lifts the limit. Nothing for the full library. */
  function renderPlan() {
    const plan = planNow();
    const line = $("plan");
    const free = plan && !plan.personal ? plan.freeSnippets : null;
    if (mail && current.waiting) {
      line.hidden = false;
      const manage = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: t("qtWaiting", current.waiting) });
      manage.addEventListener("click", openImport);
      line.replaceChildren(manage);
      return;
    }
    line.hidden = !free;
    if (!free) return;
    const count = current?.connected ? current.remoteCount : current?.kept ?? snippets.length;
    const waiting = current?.waiting ?? 0;
    const full = count >= free || waiting > 0;
    line.classList.toggle("full", full);
    const upgrade = plan.upgrade ? link(full ? t("planGetUnlimited") : t("planUnlimited"), fromHere(plan.upgrade, waiting ? "import-waiting" : full ? "library-full" : "plan-line")) : null;
    line.replaceChildren(
      `${count >= free ? t("planFull", free) : t("planCount", count, free)} `,
      ...(waiting ? [`${t("bringWaiting", waiting)} `] : []),
      ...(upgrade ? [upgrade] : []),
      ...(waiting ? [" ", forgetWaiting()] : []),
    );
  }

  /** Lets go of the imported snippets that do not fit (background.js, `waiting`). */
  function forgetWaiting() {
    const no = Object.assign(document.createElement("button"), { type: "button", className: "link", textContent: t("rateNo") });
    no.addEventListener("click", () => void act("slashtype:forget-waiting"));
    return no;
  }

  /** What Slashtype typed for the person in this browser today, counted here and sent nowhere (content.js). */
  function renderToday() {
    const today = current?.today?.day === R.dayOf(new Date()) ? current.today : null;
    const line = $("today");
    line.hidden = !today;
    if (!today) return;
    const number = new Intl.NumberFormat(document.documentElement.lang);
    line.textContent = t("todayCount", number.format(today.snippets), number.format(today.characters));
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
      kw.dir = "auto";
      kw.textContent = s.keyword;
      const what = document.createElement("span");
      what.className = "what";
      what.dir = "auto";
      what.textContent = s.name || oneLine(s.text);
      li.append(kw, what);
      if (s.here) {
        const change = document.createElement("button");
        change.type = "button";
        change.className = "link";
        change.textContent = t("change");
        change.setAttribute("aria-label", `${t("change")}: ${s.keyword}`);
        change.addEventListener("click", (event) => {
          event.stopPropagation();
          openChange(s);
        });
        li.append(change);
      }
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

  /** The form, for a new snippet (`text` is what was selected on a page) or for changing one kept in this browser. */
  function openForm(snippet) {
    changing = snippet.was ?? null;
    show("add");
    $("add-title").textContent = t(changing ? "changeTitle" : "addTitle");
    $("add-problem").hidden = true;
    $("add-delete").hidden = !changing;
    $("add-keyword").value = snippet.keyword;
    $("add-name").value = snippet.name;
    $("add-text").value = snippet.text;
    $("add-save").disabled = false;
    const keyword = $("add-keyword");
    keyword.focus();
    keyword.setSelectionRange(keyword.value.length, keyword.value.length);
  }

  const openAdd = (text) => openForm({ keyword: "/", name: "", text });
  const openChange = (s) => openForm({ ...s, was: s.keyword });

  function closeAdd() {
    changing = null;
    void send("slashtype:forget-draft");
    show("library");
    $("search").focus();
  }

  /** Back to the list, with a line that says what just happened. */
  async function done(line) {
    changing = null;
    show("library");
    await render(await send("slashtype:status"));
    $("copied").textContent = line;
    $("copied").hidden = false;
  }

  async function remove() {
    const keyword = changing;
    if (!keyword) return;
    await send("slashtype:delete", { keyword });
    await done(t("deleted", keyword));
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
      answer = await (changing ? send("slashtype:change", { snippet, was: changing }) : send("slashtype:add", { snippet }));
    } catch (error) {
      answer = { ok: false, error: String(error?.message ?? error) };
    }
    $("add-save").disabled = false;
    if (answer?.ok) {
      if (openedToAdd) {
        window.close();
        return;
      }
      await done(t("saved", answer.keyword));
      return;
    }
    if (answer?.reason === "limit") {
      const free = planNow()?.freeSnippets;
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

  /** Whether the page took the snippet into the field the cursor is in (content.js, takeChosen). The frame with the
   *  cursor answers either way; where nothing of this extension runs (the browser's own pages, a frame it may not read)
   *  nobody does, so after `until` no frame takes it any more and it is copied. */
  async function putInPage(tabId, keyword) {
    const until = Date.now() + 1000;
    const answer = await Promise.race([
      api.tabs.sendMessage(tabId, { type: "slashtype:insert", keyword, pass: crypto.randomUUID(), until }).catch(() => null),
      new Promise((resolve) => setTimeout(() => resolve(null), 1200)),
    ]);
    return answer?.inserted === true;
  }

  async function choose(snippet) {
    $("copied").hidden = true;
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (tab?.id != null && await putInPage(tab.id, snippet.keyword)) {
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
      show("library");
      $("problem").textContent = status?.error ?? t("couldNotStart");
      $("problem").hidden = false;
      return;
    }
    if (status.connected || !status.pairing) {
      const adding = !$("add").hidden;
      show(adding ? "add" : "library");
      const stored = await api.storage.local.get("library");
      if (current !== status) return;
      snippets = Array.isArray(stored.library?.snippets) ? stored.library.snippets : [];
      $("expand").checked = status.expand;
      $("offer").checked = status.offer;
      $("own").hidden = status.connected;
      $("connected").hidden = !status.connected;
      $("problem").textContent = t("keyOff");
      $("problem").hidden = status.connected || status.problem !== "key_off";
      $("synced").textContent = status.problem === "offline" ? t("syncFailed") : status.syncedAt ? ago(status.syncedAt) : t("notSynced");
      $("edit").href = utm("/app");
      if (!mail) $("bring").href = fromHere(`${status.site}/import-snippets`, "bring");
      renderList();
      renderToday();
      renderRate();
      if (adding) return;
      if (status.draft || openedToAdd) openAdd(status.draft ?? "");
      else $("search").focus();
      return;
    }
    show("pairing");
    $("pairing-code").textContent = status.pairing.code;
  }

  let action = 0;
  async function act(type, extra) {
    const request = ++action;
    try {
      const result = await send(type, extra);
      if (request === action) await render(result);
    } catch (error) {
      if (request === action) await render({ error: String(error?.message ?? error) });
    }
  }

  $("connect-button").addEventListener("click", () => void act("slashtype:connect"));
  $("pairing-cancel").addEventListener("click", () => void act("slashtype:disconnect"));
  $("pairing-open").addEventListener("click", () => void act("slashtype:connect"));
  $("pairing-restart").addEventListener("click", () => void act("slashtype:connect", { fresh: true }));
  $("pairing-check").addEventListener("click", () => void act("slashtype:sync"));
  $("sync").addEventListener("click", () => {
    $("synced").textContent = t("syncing");
    void act("slashtype:sync");
  });
  $("disconnect").addEventListener("click", () => void act("slashtype:disconnect"));
  $("expand").addEventListener("change", (event) => void api.storage.local.set({ expand: event.target.checked }));
  $("offer").addEventListener("change", (event) => void api.storage.local.set({ offer: event.target.checked }));
  $("add-open").addEventListener("click", () => openAdd(""));
  $("add-delete").addEventListener("click", () => void remove());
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
    if (area === "local" && text && current && $("add").hidden) openAdd(text);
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
    // Check a full free library on reopening, including straight back from a purchase.
    const atLimit = current?.plan?.freeSnippets && current.remoteCount >= current.plan.freeSnippets;
    if (current?.connected && (atLimit || !current.syncedAt || Date.now() - current.syncedAt > 5 * 60 * 1000)) await act("slashtype:sync");
    else if (current?.pairing) await act("slashtype:sync");
  });
})();
