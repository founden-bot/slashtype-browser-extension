/* The page that opens once, when the extension is added: a box to try a ready-made snippet in (this page loads the same
 * content.js every web page gets), a form for the person's first own one, and the way to a Slashtype library. */
(() => {
  "use strict";
  const api = globalThis.browser ?? globalThis.chrome;
  const { t, parts, translate } = globalThis.SlashtypeWords;
  const $ = (id) => document.getElementById(id);
  const code = (text) => Object.assign(document.createElement("code"), { textContent: text });
  translate();

  // The keyword to try is one that is really here; the others stand below the box.
  api.storage.local.get("library").then(({ library }) => {
    const all = Array.isArray(library?.snippets) ? library.snippets : [];
    const first = all.find((s) => s.keyword === t("starter2Keyword")) ?? all[0];
    if (!first) return;
    $("try-title").replaceChildren(...parts("welcomeTitle", code(first.keyword)));
    const others = all.filter((s) => s !== first).slice(0, 2);
    if (others.length === 2) $("try-more").replaceChildren(...parts("welcomeMore", code(others[0].keyword), code(others[1].keyword)));
    const box = $("try");
    box.addEventListener("input", () => {
      if (all.some((s) => s.text.length > s.keyword.length && box.value.includes(s.text.split("{")[0]) && s.text.split("{")[0].trim())) $("try-done").hidden = false;
    });
    box.focus();
  });

  if (api.windows?.openDefaultBrowser) {
    $("bring").textContent = t("qtImport");
    $("bring").href = api.runtime.getURL("quicktext.html");
    $("bring").addEventListener("click", event => {
      event.preventDefault();
      void api.tabs.create({ url: $("bring").href });
    });
    $("try").closest("section").append($("bring-line"));
  } else void api.runtime.sendMessage({ type: "slashtype:status" }).then((status) => {
    if (status?.site) $("bring").href = `${status.site}/import-snippets?utm_source=${status.store}&utm_medium=extension&utm_campaign=welcome`;
  }).catch(() => {});

  $("own-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const problem = $("own-problem");
    problem.hidden = true;
    $("own-saved").hidden = true;
    const snippet = { keyword: $("own-keyword").value.trim(), name: "", text: $("own-text").value };
    let answer;
    if (snippet.keyword.length < 2) answer = { error: t("needKeyword") };
    else if (!snippet.text.trim()) answer = { error: t("needText") };
    else answer = await api.runtime.sendMessage({ type: "slashtype:add", snippet }).catch((error) => ({ error: String(error?.message ?? error) }));
    if (!answer?.ok) {
      problem.textContent = answer?.reason === "limit" ? t("addFull") : answer?.error ?? t("couldNotSave");
      problem.hidden = false;
      return;
    }
    $("own-form").reset();
    $("own-saved").textContent = t("saved", answer.keyword);
    $("own-saved").hidden = false;
  });

  $("connect").addEventListener("click", async () => {
    const problem = $("connect-problem");
    problem.hidden = true;
    const answer = await api.runtime.sendMessage({ type: "slashtype:connect" }).catch((error) => ({ error: String(error?.message ?? error) }));
    if (answer?.error) {
      problem.textContent = answer.error;
      problem.hidden = false;
    }
  });
})();
