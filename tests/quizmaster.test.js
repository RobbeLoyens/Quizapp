"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

test("the first timer stays blocked until all teams are ready and the server confirms", async () => {
  const elements = new Map();
  function element(selector) {
    if (!elements.has(selector)) elements.set(selector, {
      innerHTML: "", textContent: "", hidden: false, disabled: false, open: false,
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener() {}, contains() { return false; }, querySelector() { return null; }
    });
    return elements.get(selector);
  }
  const handlers = {};
  const local = new Map();
  const session = new Map([
    ["familiyquiz-live-session", "host-token"],
    ["familiyquiz-phone-session-id", "session-one"]
  ]);
  const storage = values => ({
    getItem(key) { return values.get(key) || null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  });
  let events;
  let allowStart = false;
  let startRequests = 0;
  const scheduled = [];
  const context = {
    document: {
      body: element("body"),
      querySelector: element,
      querySelectorAll() { return []; },
      addEventListener(name, callback) { handlers[name] = callback; }
    },
    window: { addEventListener() {} },
    location: { protocol: "http:", search: "?host=host-token", pathname: "/", hash: "" },
    history: { replaceState() {} },
    localStorage: storage(local),
    sessionStorage: storage(session),
    URLSearchParams, AbortController, Uint8Array,
    crypto: webcrypto,
    CSS: { escape(value) { return value; } },
    EventSource: class { constructor() { events = this; } },
    fetch: async url => {
      if (url === "/api/start") {
        startRequests++;
        return { ok: allowStart, status: allowStart ? 200 : 409, async json() { return allowStart ? { ok: true } : { error: "A team disconnected." }; } };
      }
      return { ok: true, async json() { return url === "/api/info" ? { participantUrls: [], participantAdapters: [], otherParticipantUrls: [], networkNotice: "" } : { ok: true }; } };
    },
    setTimeout(callback, delay) { if (delay === 75) scheduled.push(callback); return 1; },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {},
    console: { error() {}, warn() {} }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"), context);
  await scheduled.shift()();
  const lobby = {
    phase: "lobby", sessionId: "session-one", nameUpdates: [],
    teams: [{ id: "team-1", taken: true, ready: true }, { id: "team-2", taken: true, ready: false }]
  };
  const send = () => events.onmessage({ data: JSON.stringify(lobby) });
  const clickTimer = () => {
    const target = { dataset: { action: "question-timer-toggle" }, closest() { return this; } };
    handlers.click({ target });
  };
  send();
  assert.equal(element("#question-timer-toggle").disabled, true);
  clickTimer();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(startRequests, 0);

  lobby.teams[1].ready = true;
  send();
  assert.equal(element("#question-timer-toggle").disabled, false);
  clickTimer();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(startRequests, 1);
  assert.equal(local.has("familiyquiz-state-v1"), false);

  allowStart = true;
  clickTimer();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(startRequests, 2);
  assert.equal(JSON.parse(local.get("familiyquiz-state-v1")).roundTimers[0].running, true);
});
