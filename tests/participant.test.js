"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

test("participants join a team, rename it and ready up before seeing the question", async () => {
  const elements = Object.fromEntries(["#team", "#team-actions", "#team-name-form", "#team-name", "#ready", "#team-message", "#round", "#connection", "#quiz-name", "#score"].map(id => [id, {
    textContent: "", innerHTML: "", value: "", disabled: false, hidden: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(name, callback) { this[name] = callback; }
  }]));
  elements["#team-name-form"].querySelector = () => ({ disabled: false });
  const storage = new Map();
  const actions = [];
  let events;
  const context = {
    document: { activeElement: null, querySelector(selector) { return elements[selector] || null; } },
    sessionStorage: {
      getItem(key) { return storage.get(key) || null; },
      setItem(key, value) { storage.set(key, value); },
      removeItem(key) { storage.delete(key); }
    },
    crypto: crypto.webcrypto,
    Uint8Array,
    fetch: async (url, options) => {
      actions.push(JSON.parse(options.body));
      return { ok: true, async json() { return { ok: true }; } };
    },
    EventSource: class { constructor() { events = this; } },
    performance: { now() { return 0; } },
    setInterval() {},
    console
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "participant.js"), "utf8"), context);
  const send = state => events.onmessage({ data: JSON.stringify(state) });
  events.onopen();
  send({ phase: "waiting", quizName: "Quiz", teams: [], round: {} });
  assert.equal(elements["#team"].disabled, true);
  assert.match(elements["#round"].innerHTML, /Waiting for the quizmaster/);

  const lobby = {
    phase: "lobby", sessionId: "session-one", quizName: "Quiz",
    teams: [{ id: "one", name: "Team One", score: 0, taken: false, ready: false },
      { id: "two", name: "Team Two", score: 0, taken: true, ready: false }],
    round: {}
  };
  send(lobby);
  assert.match(elements["#team"].innerHTML, /Team Two \(taken\)/);
  assert.match(elements["#round"].innerHTML, /Getting ready/);
  assert.doesNotMatch(elements["#round"].innerHTML, /Current question/);
  elements["#team"].value = "one";
  await elements["#team"].change();
  assert.equal(actions.at(-1).action, "join");
  assert.equal(actions.at(-1).teamId, "one");
  assert.equal(elements["#team-actions"].hidden, false);

  lobby.teams[0].taken = true;
  send(lobby);
  elements["#team-name"].value = "New name";
  await elements["#team-name-form"].submit({ preventDefault() {} });
  assert.equal(actions.at(-1).action, "rename");
  assert.equal(actions.at(-1).name, "New name");
  await elements["#ready"].click();
  assert.equal(actions.at(-1).action, "ready");
  assert.equal(actions.at(-1).ready, true);
  lobby.teams[0].ready = true;
  send(lobby);
  assert.equal(elements["#ready"].textContent, "Not ready");

  events.onerror();
  assert.equal(elements["#team-actions"].hidden, true);
  assert.match(elements["#team-message"].textContent, /press Ready again/i);
  events.onopen();
  lobby.teams[0].taken = false;
  lobby.teams[0].ready = false;
  send(lobby);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(actions.at(-1).action, "join");
  assert.equal(elements["#ready"].textContent, "Ready");

  send({ ...lobby, phase: "live", teams: [{ ...lobby.teams[0], taken: true }, lobby.teams[1]],
    round: { number: 1, title: "Questions", current: 1, total: 4, prompt: "Current question" } });
  assert.match(elements["#round"].innerHTML, /Current question/);
  assert.equal(elements["#ready"].hidden, true);
  send({ phase: "waiting", quizName: "Quiz", teams: [], round: {} });
  assert.equal(elements["#team"].disabled, true);
  assert.equal(elements["#score"].textContent, "–");
});
