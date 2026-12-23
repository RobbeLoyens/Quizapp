"use strict";

const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const path = require("node:path");

let server;
let base;
let token;

function unusedPort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.on("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const selected = listener.address().port;
      listener.close(error => error ? reject(error) : resolve(selected));
    });
  });
}

before(async () => {
  const port = await unusedPort();
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  await new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(() => reject(new Error("Server did not start.")), 10000);
    server.on("error", reject);
    server.on("exit", code => {
      if (!token) reject(new Error(`Server exited before starting (${code}).`));
    });
    server.stderr.on("data", chunk => { output += chunk; });
    server.stdout.on("data", chunk => {
      output += chunk;
      const match = output.match(/\?host=([a-f0-9]+)/);
      if (match) {
        token = match[1];
        clearTimeout(timeout);
        resolve();
      }
    });
  });
});

after(() => {
  if (server) server.kill();
});

async function openEvents(clientId = "") {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  const response = await fetch(`${base}/api/events${clientId ? `?client=${clientId}` : ""}`, { signal: controller.signal });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  return {
    async next() {
      while (!buffer.includes("\n\n")) {
        const chunk = await reader.read();
        if (chunk.done) throw new Error("Event stream ended unexpectedly.");
        buffer += decoder.decode(chunk.value, { stream: true });
      }
      const separator = buffer.indexOf("\n\n");
      const message = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      return JSON.parse(message.slice("data: ".length));
    },
    async until(predicate) {
      for (;;) {
        const value = await this.next();
        if (predicate(value)) return value;
      }
    },
    close() {
      clearTimeout(timeout);
      controller.abort();
    }
  };
}

test("rejects unauthorized updates and does not serve server files", async () => {
  const response = await fetch(`${base}/api/publish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ teams: [], round: {} })
  });
  assert.equal(response.status, 403);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/participant`)).status, 200);
});

test("broadcasts updates and gives new participants the current clue", async () => {
  const events = await openEvents();
  try {
    assert.equal(await events.next(), null);
    const clue = { quizName: "Family quiz", teams: [{ id: "one", name: "One", score: 2 }], round: { number: 1, title: "Questions", current: 3 } };
    const response = await fetch(`${base}/api/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Quizmaster-Token": token },
      body: JSON.stringify(clue)
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await events.next(), clue);
    const lateJoiner = await openEvents();
    try {
      assert.deepEqual(await lateJoiner.next(), clue);
    } finally {
      lateJoiner.close();
    }
  } finally {
    events.close();
  }
});

test("requires every connected team to be ready and keeps team names synchronized", async () => {
  const hostEvents = await openEvents();
  const participantA = "a".repeat(32);
  const participantB = "b".repeat(32);
  const sessionId = "lobby-one";
  const lobby = {
    phase: "lobby", sessionId, quizName: "Family quiz",
    teams: [{ id: "one", name: "One", score: 0 }, { id: "two", name: "Two", score: 0 }],
    round: { number: 1, prompt: "Secret until start" }
  };
  const publish = body => fetch(`${base}/api/publish`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Quizmaster-Token": token }, body: JSON.stringify(body)
  });
  const action = (clientId, teamId, actionName, extra = {}) => fetch(`${base}/api/participant`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId, sessionId, teamId, action: actionName, ...extra })
  });
  const start = () => fetch(`${base}/api/start`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Quizmaster-Token": token },
    body: JSON.stringify({ sessionId, teamIds: ["one", "two"] })
  });
  let eventsA;
  let eventsB;
  try {
    assert.equal((await publish(lobby)).status, 200);
    const waiting = await hostEvents.until(value => value && value.sessionId === sessionId);
    assert.equal(waiting.phase, "lobby");
    assert.deepEqual(waiting.round, {});
    assert.equal((await start()).status, 409);

    eventsA = await openEvents(participantA);
    eventsB = await openEvents(participantB);
    assert.equal((await action(participantA, "one", "join")).status, 200);
    assert.equal((await action(participantB, "one", "join")).status, 409);
    assert.equal((await action(participantA, "one", "rename", { name: "Christmas team" })).status, 200);
    const renamed = await hostEvents.until(value => value && value.nameUpdates && value.nameUpdates.length);
    assert.equal(renamed.teams[0].name, "Christmas team");
    assert.equal(renamed.nameUpdates[0].id, "one");
    assert.equal((await action(participantA, "one", "rename", { name: " " })).status, 400);
    assert.equal((await action(participantA, "one", "ready", { ready: true })).status, 200);
    assert.equal((await action(participantB, "two", "join")).status, 200);
    assert.equal((await start()).status, 409);
    assert.equal((await action(participantB, "two", "ready", { ready: true })).status, 200);
    await hostEvents.until(value => value && value.teams.every(team => team.ready));

    const replacementA = await openEvents(participantA);
    await hostEvents.until(value => value && value.teams[0].taken && !value.teams[0].ready);
    assert.equal((await start()).status, 409);
    assert.equal((await action(participantA, "one", "ready", { ready: true })).status, 200);
    eventsA.close();
    eventsA = replacementA;
    await hostEvents.until(value => value && value.teams.every(team => team.ready));

    eventsB.close();
    eventsB = null;
    await hostEvents.until(value => value && value.teams[1].taken === false);
    assert.equal((await start()).status, 409);
    eventsB = await openEvents(participantB);
    assert.equal((await action(participantB, "two", "join")).status, 200);
    const rejoined = await hostEvents.until(value => value && value.teams[1].taken && !value.teams[1].ready);
    assert.equal(rejoined.teams[0].ready, true);
    assert.equal((await action(participantB, "two", "ready", { ready: true })).status, 200);
    assert.equal((await start()).status, 200);
    const live = await hostEvents.until(value => value && value.phase === "live");
    assert.equal(live.round.prompt, "Secret until start");
    assert.equal((await action(participantB, "two", "ready", { ready: false })).status, 400);

    lobby.teams[0].name = "Christmas team";
    assert.equal((await publish({ ...lobby, phase: "live" })).status, 200);
    const acknowledged = await hostEvents.until(value => value && value.phase === "live" && value.nameUpdates.length === 0);
    assert.equal(acknowledged.teams[0].name, "Christmas team");
    assert.equal((await publish({ phase: "waiting", teams: [], round: {} })).status, 200);
    assert.equal((await action(participantA, "one", "heartbeat")).status, 409);
  } finally {
    if (eventsA) eventsA.close();
    if (eventsB) eventsB.close();
    hostEvents.close();
  }
});

async function checkNetworkDiscovery(shouldFail) {
  const port = await unusedPort();
  const interfaces = {
    Ethernet: [{ family: "IPv4", internal: false, address: "192.168.10.2" }],
    "Wi-Fi": [{ family: "IPv4", internal: false, address: "192.168.1.102" }],
    "Ethernet 2": [{ family: "IPv4", internal: false, address: "192.168.56.1" }],
    "vEthernet (WSL)": [{ family: "IPv4", internal: false, address: "172.17.96.1" }]
  };
  const adapters = [
    { Name: "Ethernet", InterfaceDescription: "Wired", HardwareInterface: true, NdisPhysicalMedium: 14 },
    { Name: "Wi-Fi", InterfaceDescription: "Wireless", HardwareInterface: true, NdisPhysicalMedium: 9 },
    { Name: "Ethernet 2", InterfaceDescription: "VirtualBox Host-Only Ethernet Adapter", HardwareInterface: false, NdisPhysicalMedium: 14 },
    { Name: "vEthernet (WSL)", InterfaceDescription: "Hyper-V Virtual Ethernet Adapter", HardwareInterface: false, NdisPhysicalMedium: 0 }
  ];
  const script = `
    Object.defineProperty(process, "platform", { value: "win32" });
    require("node:os").networkInterfaces = () => (${JSON.stringify(interfaces)});
    require("node:child_process").execFile = (file, args, options, callback) => {
      if (file !== "powershell.exe") throw new Error("Unexpected command");
      callback(${shouldFail ? 'new Error("adapter lookup failed")' : "null"}, ${JSON.stringify(JSON.stringify(adapters))});
    };
    require(${JSON.stringify(path.join(__dirname, "..", "server.js"))});
  `;
  const child = spawn(process.execPath, ["-e", script], {
    env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  let errors = "";
  child.stderr.on("data", chunk => { errors += chunk; });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Discovery server did not start.")), 10000);
      child.on("error", reject);
      child.on("exit", code => {
        clearTimeout(timeout);
        reject(new Error(`Discovery server exited (${code}): ${errors}`));
      });
      child.stdout.on("data", chunk => {
        output += chunk;
        if (output.includes("Keep this window")) {
          clearTimeout(timeout);
          resolve();
        }
      });
    });
    const response = await fetch(`http://127.0.0.1:${port}/api/info`);
    assert.equal(response.status, 200);
    const info = await response.json();
    const wifi = `http://192.168.1.102:${port}/participant`;
    const wired = `http://192.168.10.2:${port}/participant`;
    const virtual = `http://192.168.56.1:${port}/participant`;
    if (shouldFail) {
      assert.deepEqual(info.participantUrls, []);
      assert.match(info.networkNotice, /Could not identify/);
      assert.ok(info.otherParticipantUrls.some(item => item.url === wifi));
      assert.match(errors, /adapter lookup failed/);
    } else {
      assert.deepEqual(info.participantUrls, [wifi, wired]);
      assert.deepEqual(info.participantAdapters.map(item => item.name), ["Wi-Fi", "Ethernet"]);
      assert.ok(info.otherParticipantUrls.some(item => item.url === virtual && /VirtualBox/.test(item.name)));
      assert.match(output, /Participants: http:\/\/192\.168\.1\.102/);
      assert.doesNotMatch(output, /Participants: http:\/\/192\.168\.56\.1/);
    }
  } finally {
    child.kill();
  }
}

test("recommends physical Wi-Fi instead of host-only or virtual adapters", () => checkNetworkDiscovery(false));
test("explains address selection when Windows adapter discovery fails", () => checkNetworkDiscovery(true));

test("exits with a clear error if the server port is already in use", async () => {
  const child = spawn(process.execPath, [path.join(__dirname, "..", "server.js"), "--open"], {
    env: { ...process.env, PORT: new URL(base).port },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let errors = "";
  let output = "";
  child.stderr.on("data", chunk => { errors += chunk; });
  child.stdout.on("data", chunk => { output += chunk; });
  const timeout = setTimeout(() => child.kill(), 5000);
  try {
    const [code] = await once(child, "exit");
    assert.equal(code, 1);
    assert.match(errors, /already in use/);
    assert.doesNotMatch(output, /Quizmaster/);
  } finally {
    clearTimeout(timeout);
  }
});

test("opens the private quizmaster link when requested", { skip: process.platform !== "win32" }, async () => {
  const port = await unusedPort();
  const script = `
    const childProcess = require("node:child_process");
    const originalExecFile = childProcess.execFile;
    childProcess.execFile = (file, args, options, callback) => {
      if (file.toLowerCase() !== "rundll32.exe") return originalExecFile(file, args, options, callback);
      console.log("BROWSER_OPEN=" + JSON.stringify({ file, args }));
      callback(null);
    };
    process.argv.push("--open");
    require(${JSON.stringify(path.join(__dirname, "..", "server.js"))});
  `;
  const child = spawn(process.execPath, ["-e", script], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    const output = await new Promise((resolve, reject) => {
      let text = "";
      const timeout = setTimeout(() => reject(new Error("Browser launch was not requested.")), 15000);
      child.on("error", reject);
      child.on("exit", code => reject(new Error(`Server exited before opening the browser (${code}).`)));
      child.stdout.on("data", chunk => {
        text += chunk;
        if (text.includes("BROWSER_OPEN=") && text.includes("\n", text.indexOf("BROWSER_OPEN="))) {
          clearTimeout(timeout);
          resolve(text);
        }
      });
    });
    const url = output.match(/Quizmaster \(keep this link private\): (\S+)/)[1];
    const launch = JSON.parse(output.match(/BROWSER_OPEN=([^\r\n]+)/)[1]);
    assert.equal(launch.file.toLowerCase(), "rundll32.exe");
    assert.deepEqual(launch.args, ["url.dll,FileProtocolHandler", url]);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
  } finally {
    child.kill();
  }
});
