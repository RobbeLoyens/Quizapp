"use strict";

const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be an integer from 1 to 65535.");
const hostToken = crypto.randomBytes(24).toString("hex");
const clients = new Map();
let currentState = null;
let currentPayload = "";
let lastPublishedAt = 0;
let sessionId = null;
let quizStarted = false;
let nameRevision = 0;
const teamClaims = new Map();
const nameUpdates = new Map();
const claimTimeout = 15000;
let networkLookup;
const files = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/participant": ["participant.html", "text/html; charset=utf-8"],
  "/participant.html": ["participant.html", "text/html; charset=utf-8"],
  "/participant.js": ["participant.js", "text/javascript; charset=utf-8"],
  "/participant.css": ["participant.css", "text/css; charset=utf-8"]
};

async function discoverParticipantAddresses() {
  const addresses = Object.entries(os.networkInterfaces()).flatMap(([name, entries]) =>
    (entries || []).filter(address => address.family === "IPv4" && !address.internal)
      .map(address => ({ name, address: address.address, url: `http://${address.address}:${port}/participant` })));
  if (process.platform !== "win32") {
    return { participantUrls: addresses.map(item => item.url), participantAdapters: addresses.map(({ name, url }) => ({ name, url })), otherParticipantUrls: [], networkNotice: "Choose the address for the network your participants use." };
  }
  try {
    const script = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; $adapters = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object Name, InterfaceDescription, HardwareInterface, NdisPhysicalMedium); ConvertTo-Json -InputObject $adapters -Compress";
    const stdout = await new Promise((resolve, reject) => {
      execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, timeout: 10000 }, (error, output) => {
        if (error) reject(error);
        else resolve(output);
      });
    });
    const adapters = JSON.parse(stdout);
    if (!Array.isArray(adapters)) throw new Error("Windows returned an invalid adapter list.");
    const adapterByName = new Map(adapters.map(adapter => [adapter.Name, adapter]));
    const preferred = [];
    const other = [];
    addresses.forEach(item => {
      const adapter = adapterByName.get(item.name);
      if (adapter && adapter.HardwareInterface === true && !item.address.startsWith("169.254.")) {
        preferred.push({ name: item.name, url: item.url, wireless: [1, 9].includes(Number(adapter.NdisPhysicalMedium)) });
      } else {
        other.push({ name: adapter && adapter.InterfaceDescription ? `${item.name} — ${adapter.InterfaceDescription}` : item.name, url: item.url });
      }
    });
    preferred.sort((a, b) => Number(b.wireless) - Number(a.wireless));
    return {
      participantUrls: preferred.map(item => item.url),
      participantAdapters: preferred.map(({ name, url }) => ({ name, url })),
      otherParticipantUrls: other,
      networkNotice: preferred.length ? "" : "No active physical network address was found. Check the other addresses or connect to Wi-Fi."
    };
  } catch (error) {
    console.error("Could not identify the active network adapters:", error.message);
    return {
      participantUrls: [],
      participantAdapters: [],
      otherParticipantUrls: addresses.map(item => ({ name: item.name, url: item.url })),
      networkNotice: "Could not identify the Wi-Fi address automatically. Choose an address under Other network addresses."
    };
  }
}

function participantNetworkInfo() {
  if (!networkLookup) {
    networkLookup = discoverParticipantAddresses().finally(() => { networkLookup = undefined; });
  }
  return networkLookup;
}

function sendJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(value));
}

function publicState() {
  if (!currentState || !sessionId) return currentState;
  return {
    ...currentState,
    phase: quizStarted ? "live" : "lobby",
    teams: currentState.teams.map(team => {
      const claim = teamClaims.get(team.id);
      const update = nameUpdates.get(team.id);
      return { ...team, name: update ? update.name : team.name, taken: Boolean(claim), ready: Boolean(claim && claim.ready) };
    }),
    nameUpdates: [...nameUpdates.values()],
    round: quizStarted ? currentState.round : {}
  };
}

function broadcast() {
  const payload = JSON.stringify(publicState());
  if (payload === currentPayload) return;
  currentPayload = payload;
  clients.forEach((clientId, client) => client.write(`data: ${payload}\n\n`));
}

function clearSession() {
  sessionId = null;
  quizStarted = false;
  teamClaims.clear();
  nameUpdates.clear();
}

function expireClaims() {
  let changed = false;
  const now = Date.now();
  teamClaims.forEach((claim, teamId) => {
    if (now - claim.lastSeen > claimTimeout) {
      teamClaims.delete(teamId);
      changed = true;
    }
  });
  if (changed) broadcast();
}

function readJson(request, response, maxSize, callback) {
  let size = 0;
  const chunks = [];
  request.on("data", chunk => {
    size += chunk.length;
    if (size <= maxSize) chunks.push(chunk);
  });
  request.on("end", () => {
    if (size > maxSize) {
      sendJson(response, 413, { error: "Request is too large." });
      return;
    }
    let value;
    try {
      value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch (error) {
      sendJson(response, 400, { error: "Invalid JSON." });
      return;
    }
    callback(value);
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  if (request.method === "GET" && url.pathname === "/api/info") {
    participantNetworkInfo().then(info => sendJson(response, 200, info)).catch(error => {
      console.error("Could not inspect network addresses:", error.message);
      sendJson(response, 500, { error: "Could not inspect network addresses." });
    });
    return;
  }
  if (request.method === "GET" && url.pathname === "/api/events") {
    const clientId = url.searchParams.get("client");
    if (clientId && !/^[a-f0-9]{32}$/.test(clientId)) {
      sendJson(response, 400, { error: "Invalid participant identifier." });
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    clients.set(response, clientId);
    if (clientId) {
      teamClaims.forEach(claim => {
        if (claim.clientId === clientId) claim.ready = false;
      });
      broadcast();
    }
    response.write(`data: ${JSON.stringify(publicState())}\n\n`);
    request.on("close", () => {
      clients.delete(response);
      if (clientId && ![...clients.values()].includes(clientId)) {
        let changed = false;
        teamClaims.forEach((claim, teamId) => {
          if (claim.clientId === clientId) {
            teamClaims.delete(teamId);
            changed = true;
          }
        });
        if (changed) broadcast();
      }
    });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/participant") {
    readJson(request, response, 4096, body => {
      expireClaims();
      if (!body || typeof body !== "object" || !/^[a-f0-9]{32}$/.test(body.clientId || "") ||
          !sessionId || body.sessionId !== sessionId || !currentState ||
          ![...clients.values()].includes(body.clientId)) {
        sendJson(response, 409, { error: "The participant session is unavailable. Reconnect and try again." });
        return;
      }
      const team = currentState.teams.find(item => item.id === body.teamId);
      if (!team) {
        sendJson(response, 400, { error: "Choose an available team." });
        return;
      }
      let claim = teamClaims.get(team.id);
      if (body.action === "join") {
        if (claim && claim.clientId !== body.clientId) {
          sendJson(response, 409, { error: "This team is already selected on another device." });
          return;
        }
        teamClaims.forEach((existing, teamId) => {
          if (existing.clientId === body.clientId && teamId !== team.id) teamClaims.delete(teamId);
        });
        if (!claim) {
          claim = { clientId: body.clientId, ready: false, lastSeen: Date.now() };
          teamClaims.set(team.id, claim);
        }
      } else if (!claim || claim.clientId !== body.clientId) {
        sendJson(response, 409, { error: "Your team is no longer selected. Choose it again." });
        return;
      }
      claim.lastSeen = Date.now();
      if (body.action === "leave") {
        teamClaims.delete(team.id);
      } else if (body.action === "ready") {
        if (quizStarted || typeof body.ready !== "boolean") {
          sendJson(response, 400, { error: "Ready status can only be changed before the quiz starts." });
          return;
        }
        claim.ready = body.ready;
      } else if (body.action === "rename") {
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (!name || name.length > 28 || /[\r\n]/.test(name)) {
          sendJson(response, 400, { error: "Enter a team name between 1 and 28 characters." });
          return;
        }
        nameUpdates.set(team.id, { id: team.id, name, revision: ++nameRevision });
      } else if (body.action !== "join" && body.action !== "heartbeat") {
        sendJson(response, 400, { error: "Invalid participant action." });
        return;
      }
      broadcast();
      sendJson(response, 200, { ok: true });
    });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/start") {
    if (request.headers["x-quizmaster-token"] !== hostToken) {
      sendJson(response, 403, { error: "Quizmaster authorization required." });
      return;
    }
    readJson(request, response, 4096, body => {
      expireClaims();
      if (!currentState || !sessionId || Date.now() - lastPublishedAt > 15000) {
        sendJson(response, 409, { error: "The quizmaster connection expired. Reconnect and check each team's ready status." });
        return;
      }
      const ids = currentState.teams.map(team => team.id);
      if (!body || body.sessionId !== sessionId || !Array.isArray(body.teamIds) ||
          ids.length < 2 || body.teamIds.length !== ids.length ||
          !ids.every((id, index) => id === body.teamIds[index]) ||
          !ids.every(id => teamClaims.has(id) && teamClaims.get(id).ready)) {
        sendJson(response, 409, { error: "Every team must be connected and ready before the quiz starts." });
        return;
      }
      quizStarted = true;
      broadcast();
      sendJson(response, 200, { ok: true });
    });
    return;
  }
  if (request.method === "POST" && url.pathname === "/api/publish") {
    if (request.headers["x-quizmaster-token"] !== hostToken) {
      sendJson(response, 403, { error: "Quizmaster authorization required." });
      return;
    }
    readJson(request, response, 10 * 1024 * 1024, next => {
      if (!next || typeof next !== "object" || !Array.isArray(next.teams) || !next.round) {
        sendJson(response, 400, { error: "Invalid participant state." });
        return;
      }
      if ((next.phase === "lobby" || next.phase === "live") && typeof next.sessionId === "string" && next.sessionId) {
        if (sessionId !== next.sessionId) {
          clearSession();
          sessionId = next.sessionId;
        }
        const ids = new Set(next.teams.map(team => team.id));
        teamClaims.forEach((claim, id) => { if (!ids.has(id)) teamClaims.delete(id); });
        nameUpdates.forEach((update, id) => {
          const team = next.teams.find(item => item.id === id);
          if (!team || team.name === update.name) nameUpdates.delete(id);
        });
      } else {
        clearSession();
      }
      currentState = next;
      lastPublishedAt = Date.now();
      broadcast();
      sendJson(response, 200, { ok: true });
    });
    return;
  }
  if (request.method === "GET" && files[url.pathname]) {
    const [name, contentType] = files[url.pathname];
    fs.readFile(path.join(__dirname, name), (error, data) => {
      if (error) {
        console.error(`Could not read ${name}:`, error);
        response.writeHead(500);
        response.end("Could not load the app.");
        return;
      }
      response.writeHead(200, { "Content-Type": contentType, "Cache-Control": "no-store" });
      response.end(data);
    });
    return;
  }
  response.writeHead(404);
  response.end("Not found");
});

setInterval(() => {
  expireClaims();
  if (currentState && Date.now() - lastPublishedAt > 15000) {
    currentState = null;
    teamClaims.clear();
    broadcast();
  }
}, 1000).unref();

server.on("error", error => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. If Familiyquiz is already running, use its existing quizmaster link or close that server before trying again.`);
  } else {
    console.error("Could not start the Familiyquiz server:", error.message);
  }
  process.exitCode = 1;
});
server.listen(port, "0.0.0.0", async () => {
  const quizmasterUrl = `http://localhost:${port}/?host=${hostToken}`;
  console.log(`Quizmaster (keep this link private): ${quizmasterUrl}`);
  try {
    const info = await participantNetworkInfo();
    if (info.participantUrls.length) info.participantUrls.forEach(url => console.log(`Participants: ${url}`));
    else {
      console.log(info.networkNotice);
      info.otherParticipantUrls.forEach(item => console.log(`Other network (${item.name}): ${item.url}`));
    }
  } catch (error) {
    console.error("Could not inspect network addresses:", error.message);
  }
  console.log("Keep this window and the quizmaster page open while playing.");
  if (process.argv.includes("--open")) {
    if (process.platform !== "win32") {
      console.error("Automatic browser opening is available on Windows. Open the quizmaster link above.");
    } else {
      execFile("rundll32.exe", ["url.dll,FileProtocolHandler", quizmasterUrl], { windowsHide: true }, error => {
        if (error) console.error("Could not open the browser automatically. Open the quizmaster link above:", error.message);
      });
    }
  }
});
