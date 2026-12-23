(() => {
  "use strict";

  const teamSelect = document.querySelector("#team");
  const teamActions = document.querySelector("#team-actions");
  const nameForm = document.querySelector("#team-name-form");
  const nameInput = document.querySelector("#team-name");
  const readyButton = document.querySelector("#ready");
  const teamMessage = document.querySelector("#team-message");
  const roundElement = document.querySelector("#round");
  const connection = document.querySelector("#connection");
  const teamKey = "familiyquiz-participant-team-v2";
  const sessionKey = "familiyquiz-participant-session-v1";
  const clientKey = "familiyquiz-participant-client-v1";
  let clientId = sessionStorage.getItem(clientKey);
  if (!clientId) {
    clientId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(clientKey, clientId);
  }
  let selectedTeam = sessionStorage.getItem(teamKey) || "";
  let current = null;
  let activeSession = sessionStorage.getItem(sessionKey) || "";
  let connected = false;
  let joined = false;
  let busy = false;
  let heartbeatPending = false;
  let timerSampleAt = performance.now();

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  function render() {
    if (!current || current.phase === "waiting") {
      document.querySelector("#quiz-name").textContent = current && current.quizName ? current.quizName : "Play along";
      document.querySelector("#score").textContent = "–";
      teamSelect.disabled = true;
      teamSelect.innerHTML = "<option>Waiting for the quizmaster</option>";
      teamActions.hidden = true;
      roundElement.innerHTML = '<div class="card"><h2>Waiting for the quizmaster</h2><p>You can choose your team when the quizmaster opens the participant lobby.</p></div>';
      return;
    }
    const team = current.teams.find(item => item.id === selectedTeam);
    document.querySelector("#quiz-name").textContent = current.quizName;
    document.querySelector("#score").textContent = joined && team ? team.score : "–";
    teamSelect.disabled = !connected || busy;
    teamSelect.innerHTML = `<option value="">Select a team</option>${current.teams.map(item => `<option value="${escapeHtml(item.id)}" ${item.id === selectedTeam ? "selected" : ""} ${item.taken && item.id !== selectedTeam ? "disabled" : ""}>${escapeHtml(item.name)}${item.taken && item.id !== selectedTeam ? " (taken)" : ""}</option>`).join("")}`;
    teamActions.hidden = !joined || !team;
    if (joined && team) {
      if (document.activeElement !== nameInput || nameInput.dataset.team !== team.id) nameInput.value = team.name;
      nameInput.dataset.team = team.id;
      nameInput.disabled = !connected || busy;
      nameForm.querySelector("button").disabled = !connected || busy;
      readyButton.hidden = current.phase !== "lobby";
      readyButton.disabled = !connected || busy;
      readyButton.textContent = team.ready ? "Not ready" : "Ready";
    }
    if (current.phase === "lobby") {
      const readyCount = current.teams.filter(item => item.ready).length;
      roundElement.innerHTML = `<div class="card"><h2>Getting ready</h2><p>${readyCount} of ${current.teams.length} teams ready. Choose your team, change its name if you like, and press Ready.</p><p>The first question appears when the quizmaster starts the timer.</p></div>`;
      return;
    }
    const round = current.round;
    if (!round || !round.number) {
      roundElement.innerHTML = '<div class="card"><h2>Quiz starting</h2><p>Waiting for the first question.</p></div>';
      return;
    }
    const header = `<div class="round-heading"><span>ROUND ${round.number} / 5</span><h2>${escapeHtml(round.title)}</h2></div>`;
    const turn = round.guesser ? `<p class="turn">Now playing: <strong>${escapeHtml(round.guesser)}</strong></p>` : "";
    let body;
    if (round.number === 1) {
      body = `<p class="eyebrow">QUESTION ${round.current} OF ${round.total}</p><p class="clue">${escapeHtml(round.prompt || "Listen to the quizmaster for the question.")}</p>`;
    } else if (round.number === 2) {
      body = `<p class="eyebrow">THEME</p><p class="clue">${escapeHtml(round.theme || "Listen to the quizmaster for the theme.")}</p><div class="count"><strong>${round.remaining}</strong><span>associations left</span></div>${turn}`;
    } else if (round.number === 3) {
      const solved = new Set(round.solved.flatMap(group => group.words).map(word => word.trim().toLocaleLowerCase()));
      body = `<p class="eyebrow">${escapeHtml(round.owner)}'S GRID</p><div class="grid">${round.words.map(word => `<div class="tile ${word && solved.has(word.trim().toLocaleLowerCase()) ? "solved" : ""}">${escapeHtml(word)}</div>`).join("")}</div>${turn}<h3>Guessed themes</h3>${round.solved.length ? round.solved.map(group => `<div class="solved-group"><strong>${escapeHtml(group.theme || "Theme not set")}</strong><span>${group.words.map(escapeHtml).join(" · ")}</span></div>`).join("") : "<p>No themes guessed yet.</p>"}`;
    } else if (round.number === 4) {
      body = `<p class="eyebrow">${escapeHtml(round.owner)}'S PICTURES · ${round.current} / ${round.total}</p>${round.image ? `<img class="picture" src="${escapeHtml(round.image)}" alt="Picture clue ${round.current}">` : "<p>Waiting for a picture.</p>"}${turn}`;
    } else {
      body = `<p class="eyebrow">THEME</p><p class="clue">${escapeHtml(round.theme || "Watch or listen to the quizmaster for the theme.")}</p><div class="count"><strong>${round.remaining}</strong><span>associations left</span></div>${turn}<h3>Guessed words</h3>${round.answers.length ? `<ul class="answers">${round.answers.map(answer => `<li>${escapeHtml(answer)}</li>`).join("")}</ul>` : "<p>No associations guessed yet.</p>"}`;
    }
    const timer = round.timer ? `<div class="phone-timer"><span>TIME REMAINING</span><strong id="phone-timer-display"></strong><p id="phone-timer-notice" role="status"></p></div>` : "";
    roundElement.innerHTML = `${header}<div class="card round-card">${timer}${body}</div>`;
    renderTimer();
  }

  function renderTimer() {
    const timer = current && current.round && current.round.timer;
    const display = document.querySelector("#phone-timer-display");
    const notice = document.querySelector("#phone-timer-notice");
    if (!timer || !display || !notice) return;
    const seconds = Math.ceil(Math.max(0, timer.remaining - (timer.running ? (performance.now() - timerSampleAt) / 1000 : 0)));
    display.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    display.classList.toggle("urgent", seconds <= 10);
    notice.textContent = timer.notice || (timer.expired ? "Time is up. Waiting for the quizmaster." : "");
    notice.hidden = !notice.textContent;
  }

  async function sendAction(action, teamId, extra = {}) {
    const response = await fetch("/api/participant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, clientId, sessionId: activeSession, teamId, ...extra })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `Server returned ${response.status}.`);
  }

  async function selectTeam(teamId) {
    if (busy || !connected || !activeSession) return;
    const joiningSession = activeSession;
    busy = true;
    render();
    try {
      if (teamId) await sendAction("join", teamId);
      else if (joined && selectedTeam) await sendAction("leave", selectedTeam);
      if (!connected || activeSession !== joiningSession) return;
      selectedTeam = teamId;
      joined = Boolean(teamId);
      if (teamId) {
        sessionStorage.setItem(teamKey, teamId);
        sessionStorage.setItem(sessionKey, joiningSession);
      } else {
        sessionStorage.removeItem(teamKey);
        sessionStorage.removeItem(sessionKey);
      }
      teamMessage.textContent = teamId ? "Team selected." : "Choose a team to join.";
    } catch (error) {
      console.error("Could not select the team.", error);
      if (!joined && teamId === selectedTeam) {
        selectedTeam = "";
        sessionStorage.removeItem(teamKey);
        sessionStorage.removeItem(sessionKey);
      }
      teamMessage.textContent = error.message || "Could not select the team.";
    } finally {
      busy = false;
      render();
    }
  }

  teamSelect.addEventListener("change", () => selectTeam(teamSelect.value));
  nameForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!joined || busy) return;
    busy = true;
    const name = nameInput.value.trim();
    render();
    try {
      await sendAction("rename", selectedTeam, { name });
      teamMessage.textContent = "Team name saved.";
    } catch (error) {
      console.error("Could not rename the team.", error);
      teamMessage.textContent = error.message || "Could not save the team name.";
    } finally {
      busy = false;
      render();
    }
  });
  readyButton.addEventListener("click", async () => {
    const team = current && current.teams.find(item => item.id === selectedTeam);
    if (!joined || !team || busy) return;
    busy = true;
    render();
    try {
      await sendAction("ready", selectedTeam, { ready: !team.ready });
      teamMessage.textContent = team.ready ? "Your team is not ready." : "Your team is ready.";
    } catch (error) {
      console.error("Could not update ready status.", error);
      teamMessage.textContent = error.message || "Could not update ready status.";
    } finally {
      busy = false;
      render();
    }
  });

  const events = new EventSource(`/api/events?client=${clientId}`);
  events.onopen = () => {
    connected = true;
    connection.textContent = "Connected";
    render();
  };
  events.onerror = () => {
    connected = false;
    joined = false;
    connection.textContent = "Reconnecting…";
    connection.classList.remove("live");
    teamMessage.textContent = "Disconnected. Rejoin your team and press Ready again after reconnecting.";
    render();
  };
  events.onmessage = event => {
    try {
      current = JSON.parse(event.data);
      timerSampleAt = performance.now();
      const nextSession = current && current.sessionId || "";
      if (activeSession && nextSession !== activeSession) {
        selectedTeam = "";
        joined = false;
        sessionStorage.removeItem(teamKey);
        sessionStorage.removeItem(sessionKey);
      }
      activeSession = nextSession;
      connection.textContent = current && current.phase === "live" ? "Live" : "Waiting";
      connection.classList.toggle("live", Boolean(current && current.phase === "live"));
      if (joined && !busy && current && !current.teams.some(team => team.id === selectedTeam && team.taken)) {
        joined = false;
        selectedTeam = "";
        sessionStorage.removeItem(teamKey);
        sessionStorage.removeItem(sessionKey);
        teamMessage.textContent = "Your team is no longer selected. Choose it again.";
      }
      render();
      if (connected && !joined && !busy && selectedTeam && current && current.teams.some(team => team.id === selectedTeam)) {
        selectTeam(selectedTeam);
      }
    } catch (error) {
      console.error("Could not display the quiz update.", error);
      connection.textContent = "Invalid update";
      connection.classList.remove("live");
    }
  };
  setInterval(async () => {
    if (!connected || !joined || busy || heartbeatPending) return;
    heartbeatPending = true;
    const heartbeatSession = activeSession;
    const heartbeatTeam = selectedTeam;
    try {
      await sendAction("heartbeat", heartbeatTeam);
    } catch (error) {
      console.error("Could not keep the team connected.", error);
      if (activeSession === heartbeatSession && selectedTeam === heartbeatTeam) {
        joined = false;
        selectedTeam = "";
        sessionStorage.removeItem(teamKey);
        sessionStorage.removeItem(sessionKey);
        teamMessage.textContent = error.message || "Connection lost. Choose your team again.";
        render();
      }
    } finally {
      heartbeatPending = false;
    }
  }, 4000);
  setInterval(renderTimer, 200);
})();
