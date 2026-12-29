// A file is read and reviewed in this tab only. Only checked, converted replies go to the background on Save.
(() => {
  "use strict";
  const { t, parts, translate } = globalThis.SlashtypeWords;
  const R = globalThis.SlashtypeReader;
  const $ = id => document.getElementById(id);
  const el = (tag, text) => Object.assign(document.createElement(tag), { dir: "auto", textContent: text });
  const ask = (type, extra = {}) => browser.runtime.sendMessage({ type: "slashtype:" + type, ...extra });
  let state, status, rows = [], controls = [], sequence = 0, revision = 0, saving = false;
  const selected = () => controls.filter(c => c.input.checked).map(c => c.row);
  translate();
  $("limits").textContent = "JSON / XML · " + R.IMPORT_MAX_BYTES / 1000000 + " MB · " + R.IMPORT_MAX_ROWS + " " + t("snippetsList");
  function problem(key) {
    $("problem").textContent = key ? t(key) : "";
    $("problem").hidden = !key;
    if (key) $("problem").scrollIntoView({ block: "nearest" });
  }
  const needsReview = row => row.text.includes("[[");
  function preview(row, input) {
    const box = document.createElement("div");
    box.className = "row";
    if (input) box.append(input);
    const details = document.createElement("details");
    const summary = document.createElement("summary");
    summary.append(el("code", row.keyword), el("span", row.name ? "  " + row.name : ""));
    if (needsReview(row)) summary.append(el("span", " · " + t("qtLiteral")));
    const body = el("pre", "");
    details.append(summary, body);
    // Build the preview only when opened. A large export can contain thousands of fields.
    details.addEventListener("toggle", () => {
      if (!details.open || body.hasChildNodes()) return;
      const fields = R.findBlanks(row.text);
      let end = 0;
      for (const field of fields) {
        body.append(row.text.slice(end, field.start), el("mark", row.text.slice(field.start, field.end)));
        end = field.end;
      }
      body.append(row.text.slice(end));
      if (fields.length) {
        const note = el("p", t("addBlanks"));
        note.className = "small";
        details.append(note);
      }
    });
    box.append(details);
    return box;
  }
  function counts() {
    const count = selected().length;
    const available = controls.filter(c => !c.input.disabled).length;
    $("all").checked = count === available && count > 0;
    $("all").disabled = available === 0;
    $("all").indeterminate = count > 0 && count < available;
    $("selected").textContent = t("snippetsList") + " (" + count + "/" + controls.length + ")";
    const kept = state.kept.filter(([, sample]) => !sample || !$("replace").checked);
    const now = Math.min(count, Math.max(0, state.limit - kept.length));
    $("now").textContent = t("qtNow", now);
    $("later").textContent = count > now ? t("qtWaiting", count - now) + " · " + t("planUnlimited") : "";
    $("save").disabled = saving || !count || count - now > state.capacity;
    if (count - now > state.capacity) $("later").textContent += " " + t("addFull");
  }
  function draw() {
    const taken = new Set([...state.pending, ...state.kept.filter(([, sample]) => !sample || !$("replace").checked).map(([keyword]) => keyword)]);
    const old = new Map(controls.filter(c => !c.input.disabled).map(c => [c.row, c.input.checked]));
    controls = rows.map(row => {
      const input = document.createElement("input");
      input.type = "checkbox";
      input.disabled = taken.has(row.keyword);
      input.checked = !input.disabled && (old.get(row) ?? !needsReview(row));
      input.setAttribute("aria-label", row.keyword + " " + row.name);
      const box = preview(row, input);
      if (input.disabled) box.querySelector("summary").append(el("span", " · " + t("exists", row.keyword)));
      input.onchange = counts;
      return { input, box, row };
    });
    $("rows").replaceChildren(...controls.map(c => c.box));
    $("samples").hidden = !state.kept.some(([, sample]) => sample);
    $("review").hidden = false;
    counts();
  }
  function reset(clearFile = true) {
    sequence++;
    rows = [];
    controls = [];
    $("replace").checked = false;
    if (clearFile) $("file").value = "";
    $("review").hidden = true;
    $("rows").replaceChildren();
    $("omitted").replaceChildren();
  }
  $("replace").onchange = draw;
  $("all").onchange = () => {
    for (const { input } of controls) if (!input.disabled) input.checked = $("all").checked;
    counts();
  };
  $("file").onchange = async () => {
    const file = $("file").files[0];
    reset(false);
    const request = sequence;
    problem(null);
    if (!file) return;
    try {
      if (file.size > R.IMPORT_MAX_BYTES) throw Error();
      const raw = (await file.text()).trim();
      if (request !== sequence) return;
      let report;
      if (/^(?:<\?xml[^>]*>\s*)?<quicktext\b/i.test(raw)) report = R.quicktextXmlEntries(raw);
      else {
        const data = JSON.parse(raw);
        if (!R.isQuicktext(data)) throw Error();
        report = R.quicktextEntries(data);
      }
      const total = report.entries.length + report.unsupported.length;
      if (!total || total > R.IMPORT_MAX_ROWS) throw Error();
      const omitted = report.unsupported.map(s => s.keyword || "…");
      const seen = new Set();
      for (const entry of report.entries) {
        const checked = R.checkSnippet({ ...entry, keyword: R.importKeyword(entry.keyword, true), text: entry.text.replace(/\r\n?/g, "\n") });
        if (!checked.snippet || seen.has(checked.snippet.keyword)) omitted.push(entry.keyword || entry.name || "…");
        else {
          seen.add(checked.snippet.keyword);
          rows.push(checked.snippet);
        }
      }
      $("skips").hidden = !omitted.length;
      $("skipped").textContent = t("qtSkip", omitted.length);
      $("omitted").replaceChildren(...omitted.map(s => el("li", s)));
      draw();
    } catch {
      if (request === sequence) {
        reset();
        problem("qtBad");
      }
    }
  };
  $("save").onclick = async () => {
    if (saving || $("save").disabled) return;
    saving = true;
    const snippets = selected();
    $("save").disabled = $("file").disabled = true;
    $("review").inert = true;
    problem(null);
    try {
      const answer = await ask("quicktext", { snippets, review: { state, replace: $("replace").checked } });
      if (!answer?.ok) {
        await refresh();
        problem("couldNotSave");
        return;
      }
      reset();
      $("choose").hidden = true;
      $("result").hidden = false;
      $("saved").textContent = t("qtNow", answer.added);
      $("example").hidden = !answer.added;
      if (answer.added) {
        $("try-title").replaceChildren(...parts("welcomeTitle", el("code", snippets[0].keyword)));
        $("try").focus();
      }
      await refresh();
    } catch { problem("couldNotSave"); }
    finally {
      saving = $("file").disabled = $("review").inert = false;
      if (controls.length) counts();
    }
  };
  $("again").onclick = () => {
    $("try").value = "";
    $("result").hidden = true;
    $("choose").hidden = false;
    $("file").focus();
  };
  async function refresh() {
    const id = ++revision;
    const [next, info, local] = await Promise.all([ask("review"), ask("status"), browser.storage.local.get(["waiting", "remote"])]);
    if (id !== revision) return;
    if (!next?.kept || !info?.site) throw Error();
    const changed = JSON.stringify(next) !== JSON.stringify(state);
    state = next;
    status = info;
    if (next.connected) reset();
    else if (changed && rows.length) draw();
    $("choose").hidden = next.connected || !$("result").hidden;
    $("again").hidden = next.connected;
    $("pairing").hidden = !info.pairing;
    $("code").textContent = info.pairing?.code ?? "";
    $("connected").hidden = !info.connected;
    $("synced").textContent = info.problem ? t("syncFailed") : t("snippetsList") + " · " + info.remoteCount;
    const waiting = local.waiting ?? [];
    $("pending").hidden = !waiting.length;
    $("waiting").textContent = t("qtWaiting", waiting.length);
    const taken = new Set(info.connected ? local.remote?.snippets.map(s => s.keyword) : []);
    const eligible = waiting.some(s => !taken.has(s.keyword));
    $("queue").replaceChildren(...waiting.map(s => {
      const box = preview(s);
      if (taken.has(s.keyword)) box.querySelector("summary").append(el("span", " · " + t("exists", s.keyword)));
      const remove = el("button", t("delete"));
      remove.className = "quiet";
      remove.type = "button";
      remove.onclick = async () => {
        try {
          const answer = await ask("drop-pending", { snippet: s });
          if (!answer?.ok) throw Error();
          await refresh();
        } catch { problem("couldNotSave"); }
      };
      box.querySelector("details").append(remove);
      return box;
    }));
    $("connect").hidden = next.connected;
    const full = !info.plan?.personal && info.plan?.freeSnippets && info.remoteCount >= info.plan.freeSnippets;
    $("upgrade").hidden = !(info.connected && full && info.plan.upgrade && eligible);
    $("instructions").hidden = next.connected;
  }
  async function act(type, url) {
    problem(null);
    try {
      const answer = await ask(type, url ? { url } : {});
      if (answer?.error) throw Error();
      await refresh();
    } catch { problem("unreachable"); }
  }
  $("connect").onclick = () => act("connect");
  $("check").onclick = $("sync").onclick = () => act("sync");
  $("cancel").onclick = () => act("disconnect");
  function visit(path) {
    const url = new URL(path, status.site);
    url.searchParams.set("utm_source", status.store);
    url.searchParams.set("utm_medium", "extension");
    url.searchParams.set("utm_campaign", "quicktext");
    return act("open", url.href);
  }
  $("upgrade").onclick = () => { if (status.connected && !status.plan?.personal && status.plan?.upgrade) void visit(status.plan.upgrade); };
  $("web").onclick = () => visit("/app/import");
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && ["key", "pairing", "own", "waiting", "remote", "plan", "problem"].some(k => k in changes)) {
      void refresh().catch(() => problem("couldNotStart"));
    }
  });
  void refresh().catch(() => problem("couldNotStart"));
})();
