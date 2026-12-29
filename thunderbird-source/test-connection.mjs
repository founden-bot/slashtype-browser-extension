/** Exercise the real background script with delayed browser storage and network replies.
 * No accounts, app keys, or network calls outside this test. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const code = readFileSync(new URL("../thunderbird/background.js", import.meta.url), "utf8");
const sample = { keyword: "/order", text: "On the way", name: "Order" };
const success = (snippets, personal = true) => Response.json({
  version: 1, snippets, plan: { personal, free_snippets: personal ? null : 20 },
});
const session = () => ({ key: "first", own: [], remote: { version: 1, snippets: [sample] }, plan: { personal: false, freeSnippets: 20 } });
const pending = () => {
  let reply, start;
  const response = new Promise(resolve => { reply = resolve; });
  const called = new Promise(resolve => { start = resolve; });
  return { called, reply, fetch: () => { start(); return response; } };
};
function host(initial, fetch) {
  const values = structuredClone(initial);
  const event = { addListener() {} };
  const chrome = {
    storage: { local: {
      async get(keys) { return structuredClone(Object.fromEntries([keys].flat().filter(k => k in values).map(k => [k, values[k]]))); },
      async set(value) { Object.assign(values, structuredClone(value)); },
      async remove(keys) { for (const k of [keys].flat()) delete values[k]; },
    } },
    runtime: { onMessage: event, onInstalled: event, onStartup: event },
    alarms: { onAlarm: event, async clear() {}, async create() {} },
  };
  const context = vm.createContext({ chrome, URLSearchParams, TextEncoder, btoa, fetch: async (...args) => fetch(...args), setTimeout() {} });
  vm.runInContext(code, context);
  return { values, run: command => vm.runInContext(command, context) };
}

const cases = {
  async cancel() {
    const p = pending();
    const h = host({ pairing: { secret: "original" }, own: [sample] }, url => url.endsWith("/poll") ? p.fetch() : success([]));
    const checking = h.run("poll()");
    await p.called;
    await h.run("disconnect()");
    p.reply(Response.json({ state: "ready", key: "cancelled" }));
    await checking;
    assert.equal(h.values.key, undefined);
    assert.deepEqual(h.values.own, [sample]);
  },
  async codeReplacement() {
    const p = pending();
    const h = host({ pairing: { secret: "old" } }, p.fetch);
    const checking = h.run("poll()");
    await p.called;
    h.values.pairing = { secret: "new" };
    p.reply(Response.json({ state: "expired" }));
    await checking;
    assert.equal(h.values.pairing?.secret, "new");
  },
  async disconnect() {
    const p = pending();
    const h = host(session(), p.fetch);
    const reading = h.run("sync()");
    await p.called;
    await h.run("disconnect()");
    p.reply(success([sample]));
    await reading;
    assert.equal(h.values.remote, undefined);
    assert.equal(h.values.plan, undefined);
    assert.deepEqual(h.values.library.snippets, []);
  },
  async upgraded() {
    const p = pending();
    let n = 0;
    const h = host(session(), () => ++n === 1 ? p.fetch() : success([sample]));
    const first = h.run("sync()");
    await p.called;
    await h.run("sync()");
    p.reply(success([], false));
    await first;
    assert.equal(h.values.plan.personal, true);
    assert.deepEqual(h.values.library.snippets, [sample]);
  },
  async newAccount() {
    const p = pending();
    const h = host(session(), p.fetch);
    const first = h.run("sync()");
    await p.called;
    await h.run("disconnect()");
    h.values.key = "second";
    p.reply(new Response("", { status: 401 }));
    await first;
    assert.equal(h.values.key, "second");
  },
  async localEdit() {
    const p = pending();
    const h = host({ ...session(), own: [sample] }, (_url, init) => init.method === "POST" ? p.fetch() : success([]));
    const moving = h.run("sync()");
    await p.called;
    await h.run('saveOwn({keyword:"/order",name:"Order",text:"New local text"},"/order")');
    p.reply(Response.json({ added: sample }, { status: 201 }));
    await moving;
    assert.equal(h.values.own[0]?.text, "New local text");
  },
  async stillTypingDuringUpload() {
    const saved = [sample, { keyword: "/next", text: "Next steps", name: "" }];
    const holdSecond = pending();
    let reads = 0, posts = 0;
    const h = host({ ...session(), own: saved }, (_url, init) => {
      if (init.method === "POST") {
        if (++posts === 2) return holdSecond.fetch();
        return Response.json({ added: saved[0] }, { status: 201 });
      }
      if (++reads === 2) throw new Error("offline after upload");
      return success(reads === 1 ? [] : saved);
    });
    const syncing = h.run("sync()");
    await holdSecond.called;
    const typed = () => h.values.library.snippets.map(s => s.text).sort();
    const during = typed();
    holdSecond.reply(Response.json({ added: saved[1] }, { status: 201 }));
    assert.equal((await syncing).reason, "offline");
    const expected = saved.map(s => s.text).sort();
    assert.deepEqual(during, expected);
    assert.deepEqual(typed(), expected);
    await h.run("sync()");
    assert.deepEqual(typed(), expected);
    assert.equal(posts, 2);
    assert.deepEqual(h.values.own, []);
  },
  async disconnectDuringUpload() {
    const p = pending();
    const h = host({ ...session(), own: [sample] }, (_url, init) => init.method === "POST" ? p.fetch() : success([]));
    const syncing = h.run("sync()");
    await p.called;
    await h.run("disconnect()");
    p.reply(Response.json({ added: sample }, { status: 201 }));
    await syncing;
    assert.equal(h.values.remote, undefined);
    assert.deepEqual(h.values.own, [sample]);
    assert.deepEqual(h.values.library.snippets, [{ ...sample, here: true }]);
  },
  async earlierReadAfterUpload() {
    const upload = pending(), earlier = pending(), refresh = pending();
    let reads = 0;
    const h = host({ ...session(), own: [sample] }, (_url, init) => {
      if (init.method === "POST") return upload.fetch();
      if (++reads === 1) return success([]);
      return reads === 2 ? earlier.fetch() : refresh.fetch();
    });
    const moving = h.run("sync()");
    await upload.called;
    const alsoReading = h.run("sync()");
    await earlier.called;
    upload.reply(Response.json({ added: sample }, { status: 201 }));
    await refresh.called;
    earlier.reply(success([]));
    assert.equal((await alsoReading).reason, "stale");
    assert.deepEqual(h.values.library.snippets, [sample]);
    refresh.reply(success([sample]));
    await moving;
    assert.deepEqual(h.values.library.snippets, [sample]);
  },
  async capAndUpgrade() {
    const remote = Array.from({ length: 20 }, (_, i) => ({ keyword: "/r" + i, text: "Reply " + i, name: "" }));
    const saved = [sample, { keyword: "/r1", text: "My version", name: "" }];
    let paid = false;
    const h = host({ ...session(), own: saved }, (_url, init) => {
      if (init.method !== "POST") return success(remote, paid);
      assert(paid);
      remote.push(JSON.parse(init.body));
      return Response.json({ added: sample }, { status: 201 });
    });
    await h.run("sync()");
    assert.equal((await h.run("status()")).remoteCount, 20);
    assert.deepEqual(h.values.own, saved);
    paid = true;
    await h.run("sync()");
    assert.deepEqual(h.values.own, [saved[1]]);
    assert.equal(h.values.remote.snippets.length, 21);
    await h.run("disconnect()");
    assert.equal(h.values.library.snippets[0].text, "My version");
  },
  async bringRace() {
    // Two hand-overs at once and an account that fills up: nothing is lost and nothing is there twice.
    const rows = (from, count) => JSON.stringify(Array.from({ length: count }, (_, i) => ({ keyword: "/b" + (from + i), text: "Text " + (from + i), name: "" })));
    const h = host({ own: [sample] }, () => success([]));
    await Promise.all([h.run(`bringIn(${rows(0, 15)})`), h.run(`bringIn(${rows(10, 15)})`)]);
    assert.equal(h.values.own.length, 20);
    assert.equal(h.values.waiting.length, 6);
    assert.equal(new Set([...h.values.own, ...h.values.waiting].map(s => s.keyword)).size, 26);
  },
  async bringOffline() {
    const h = host({ ...session(), waiting: [sample, { keyword: "/b", text: "B", name: "" }] }, (url, init) => {
      if (init.method === "POST") throw new Error("offline");
      return success([sample]);
    });
    await h.run("sync()");
    assert.deepEqual(h.values.waiting.map(s => s.keyword), ["/b"]);
  },
  async waitingBatches() {
    // Both the UTF-8 byte budget and the row limit must hold. An unrelated reply at the
    // same keyword cannot remove a local reply, even if a different batch succeeds.
    const waiting = Array.from({ length: 1100 }, (_, i) => ({
      keyword: "/case" + i, name: "Template " + i, text: i < 80 ? "字".repeat(4500) : "Reply " + i,
    }));
    const conflict = { ...sample, text: "My local version" };
    const remote = [sample];
    let batches = 0;
    const h = host({ ...session(), waiting: [conflict, ...waiting] }, (url, init) => {
      if (init.method !== "POST") return success(remote);
      assert(url.endsWith("/api/v1/import"));
      const file = Buffer.from(JSON.parse(init.body).content, "base64");
      assert(file.length <= 1_000_000);
      const rows = JSON.parse(file.toString());
      assert(rows.length <= 1000);
      batches++;
      for (const { keyword, text, label } of rows) remote.push({ keyword, text, name: label });
      return Response.json({ added: rows.length, leftOut: 0 });
    });
    await h.run("sync()");
    assert.equal(batches, 3);
    assert.deepEqual(remote, [sample, ...waiting]);
    assert.deepEqual(h.values.waiting, [conflict]);
    await h.run("sync()");
    assert.equal(batches, 3);
  },
};
for (const [name, test] of Object.entries(cases)) {
  try { await test(); console.log("PASS", name); }
  catch (error) { console.error("FAIL", name, error.message.slice(0, 100)); process.exitCode = 1; }
}
