(() => {
  "use strict";

  const STORAGE_KEY = "familiyquiz-state-v1";
  const LIBRARY_KEY = "familiyquiz-library-v1";
  const CONFIG_TABS = [
    { id: "quiz", label: "Quiz & teams" },
    { id: "round1", label: "To the power of 2" },
    { id: "round2", label: "Associates" },
    { id: "round3", label: "Wordlinker" },
    { id: "round4", label: "Piclinker" },
    { id: "round5", label: "Final associations" },
    { id: "timers", label: "Timers" },
    { id: "scoring", label: "Scoring" },
    { id: "library", label: "My quizzes" }
  ];
  const ROUNDS = [
    { title: "To the power of 2", short: "Question checkpoints", description: "A classic question round with score checkpoints at regular square-root intervals." },
    { title: "Associates", short: "Four associations", description: "Each team has a theme and four chosen associations. If one team passes, another can take a turn." },
    { title: "Wordlinker", short: "Find the connections", description: "Find three groups of four linked words and guess each group's theme." },
    { title: "Piclinker", short: "Picture clues", description: "Each team has ten pictures. Pass the remaining pictures to another team." },
    { title: "Final associations", short: "Beat the timer", description: "Each team names associations with its own theme before time runs out." }
  ];
  const PERFECT_SQUARES = [4, 9, 16, 25, 36, 49, 64, 81, 100];
  const PICTURES_PER_TEAM = 10;
  const FINAL_ASSOCIATIONS = 5;
  const VIDEO_DATABASE = "familiyquiz-videos-v1";

  const emptyTheme = () => ({ theme: "", answers: ["", "", "", ""], found: 0, passed: [] });
  const emptyWordGroup = () => ({ theme: "", linkedWords: Array(4).fill(""), solved: false, solvedBy: null });
  const emptyWordGroups = () => Array.from({ length: 3 }, emptyWordGroup);
  const emptyWordPuzzle = teamId => ({ words: Array(12).fill(""), groups: emptyWordGroups(), guesserId: teamId, passed: [], reveal: false });
  const emptyPictureSet = teamId => ({ pictures: [], current: 0, guesserId: teamId, solved: [], revealed: false });
  const emptyFinalMedia = () => ({ type: "text", youtubeUrl: "", fileId: "", fileName: "" });
  const emptyFinalTurn = (teamId, seconds) => ({ guesserId: teamId, passed: [], remaining: seconds, finished: false });
  const emptyRoundTimer = (key, seconds = 60) => ({ key, seconds, remaining: seconds, running: false, expired: false });
  const newState = () => ({
    quizName: "Christmas Eve Quiz",
    currentQuizId: null,
    currentRound: 0,
    projection: false,
    teams: [
      { id: "team-1", name: "Team 1", score: 0 },
      { id: "team-2", name: "Team 2", score: 0 }
    ],
    selectedTeamId: "team-1",
    roundPoints: Array(ROUNDS.length).fill(1),
    roundTimers: [emptyRoundTimer("0"), emptyRoundTimer("team-1"), emptyRoundTimer("team-1"), emptyRoundTimer("team-1:0")],
    round1: { limit: 16, current: 0, questions: Array.from({ length: 16 }, () => ({ prompt: "", answer: "" })) },
    round2: { themes: { "team-1": emptyTheme(), "team-2": emptyTheme() }, activeThemeId: "team-1", guesserId: "team-1", reveal: false, started: false },
    round3: { activeTeamId: "team-1", puzzles: { "team-1": emptyWordPuzzle("team-1"), "team-2": emptyWordPuzzle("team-2") } },
    round4: { activeTeamId: "team-1", sets: { "team-1": emptyPictureSet("team-1"), "team-2": emptyPictureSet("team-2") } },
    round5: { themes: { "team-1": "", "team-2": "" }, media: { "team-1": emptyFinalMedia(), "team-2": emptyFinalMedia() }, associations: { "team-1": Array(FINAL_ASSOCIATIONS).fill(""), "team-2": Array(FINAL_ASSOCIATIONS).fill("") }, turns: { "team-1": emptyFinalTurn("team-1", 60), "team-2": emptyFinalTurn("team-2", 60) }, found: {}, reveal: false, seconds: 60, activeTeamId: "team-1", started: false, running: false, answers: {} }
  });

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const nav = $("#round-nav");
  const heading = $("#page-heading");
  const scoreboard = $("#scoreboard");
  const teamControls = $("#team-controls");
  const content = $("#round-content");
  const finalVideo = $("#final-video");
  const toast = $("#toast");
  const saveIndicator = $("#save-indicator");
  const configurationDialog = $("#configuration-dialog");
  const configurationNav = $("#configuration-nav");
  const configurationPanel = $("#configuration-panel");
  const phoneSession = $("#phone-session");
  let state = loadState();
  let configurationTab = "quiz";
  let configurationWordTeamId = null;
  let configurationPictureTeamId = null;
  let toastTimer;
  let countdown;
  let finalTimerDeadline;
  let questionCountdown;
  let questionTimerDeadline;
  let questionTimerIndex;
  let finalVideoKey = "";
  let finalVideoObjectUrl = "";
  let finalVideoReady = false;
  const videoUploads = new WeakMap();
  const hostParams = new URLSearchParams(location.search);
  const hostTokenFromUrl = hostParams.get("host");
  if (location.protocol === "http:" && hostTokenFromUrl) {
    sessionStorage.setItem("familiyquiz-host-token", hostTokenFromUrl);
    hostParams.delete("host");
    const query = hostParams.toString();
    history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
  }
  const phoneHostToken = location.protocol === "http:" ? sessionStorage.getItem("familiyquiz-host-token") : null;
  const liveSessionKey = "familiyquiz-live-session";
  const phoneSessionIdKey = "familiyquiz-phone-session-id";
  const phoneQuizStartedKey = "familiyquiz-phone-quiz-started";
  let phoneSessionId = phoneHostToken ? sessionStorage.getItem(phoneSessionIdKey) : null;
  let phoneSessionStarted = Boolean(phoneHostToken && phoneSessionId && sessionStorage.getItem(liveSessionKey) === phoneHostToken);
  let phoneQuizStarted = Boolean(phoneSessionStarted && sessionStorage.getItem(phoneQuizStartedKey) === phoneSessionId);
  let phoneLobbyState = null;
  let phoneStartPending = false;
  let phoneStartController;
  const appliedNameRevisions = new Map();
  let phoneUrls = [];
  let phoneAdapters = [];
  let phoneOtherUrls = [];
  let phoneNetworkNotice = "";
  let phoneConnected = false;
  let phoneError = "Connecting to the local server.";
  let phonePending = null;
  let phonePublishing = false;
  let phonePublishTimer;

  function participantState() {
    if (!phoneSessionStarted) {
      return { phase: "waiting", quizName: state.quizName, teams: [], round: {} };
    }
    const number = state.currentRound + 1;
    const round = { number, title: ROUNDS[state.currentRound].title };
    if (number === 1) {
      const source = state.round1;
      Object.assign(round, { current: source.current + 1, total: source.limit, prompt: (source.questions[source.current] || {}).prompt || "" });
    } else if (number === 2) {
      const source = state.round2;
      const theme = source.themes[source.activeThemeId] || emptyTheme();
      Object.assign(round, { theme: theme.theme, remaining: Math.max(0, 4 - (theme.found || 0)), guesser: teamById(source.guesserId).name });
    } else if (number === 3) {
      const source = state.round3;
      const puzzle = source.puzzles[source.activeTeamId];
      Object.assign(round, {
        owner: teamById(source.activeTeamId).name,
        guesser: teamById(puzzle.guesserId).name,
        words: [...puzzle.words],
        solved: puzzle.groups.filter(group => group.solved).map(group => ({ theme: group.theme, words: group.linkedWords.filter(Boolean) }))
      });
    } else if (number === 4) {
      const source = state.round4;
      const set = source.sets[source.activeTeamId];
      const picture = set.pictures[set.current];
      Object.assign(round, { owner: teamById(source.activeTeamId).name, guesser: teamById(set.guesserId).name, current: picture ? set.current + 1 : 0, total: set.pictures.length, image: picture ? picture.image : "" });
    } else {
      const source = state.round5;
      const ownerId = source.activeTeamId;
      Object.assign(round, {
        theme: source.media[ownerId].type === "text" ? source.themes[ownerId] : "",
        guesser: teamById(source.turns[ownerId].guesserId).name,
        answers: [...(source.answers[ownerId] || [])],
        remaining: Math.max(0, FINAL_ASSOCIATIONS - finalFoundCount(source, ownerId))
      });
    }
    if (number <= 4) {
      const timer = state.roundTimers[number - 1];
      round.timer = { remaining: currentQuestionSeconds(timer), running: timer.running, expired: timer.expired };
    } else {
      const source = state.round5;
      const turn = source.turns[source.activeTeamId];
      round.timer = {
        remaining: source.running && finalTimerDeadline !== undefined ? Math.max(0, (finalTimerDeadline - Date.now()) / 1000) : turn.remaining,
        running: source.running,
        expired: false,
        notice: source.timeoutNotice || ""
      };
    }
    return { phase: phoneQuizStarted ? "live" : "lobby", sessionId: phoneSessionId, quizName: state.quizName, teams: state.teams.map(team => ({ id: team.id, name: team.name, score: team.score })), round };
  }

  function allTeamsReady() {
    return Boolean(phoneSessionStarted && phoneConnected && phoneLobbyState &&
      phoneLobbyState.sessionId === phoneSessionId && phoneLobbyState.phase === "lobby" &&
      phoneLobbyState.teams.length === state.teams.length &&
      state.teams.every(team => phoneLobbyState.teams.some(item => item.id === team.id && item.taken && item.ready)));
  }

  function closePhoneSession() {
    if (phoneStartController) phoneStartController.abort();
    phoneSessionStarted = false;
    phoneQuizStarted = false;
    phoneSessionId = null;
    phoneLobbyState = null;
    appliedNameRevisions.clear();
    sessionStorage.removeItem(liveSessionKey);
    sessionStorage.removeItem(phoneSessionIdKey);
    sessionStorage.removeItem(phoneQuizStartedKey);
  }

  function timerGateMessage(index) {
    if (phoneStartPending) return "Starting the quiz...";
    if (phoneQuizStarted) return "";
    if (!phoneHostToken || !phoneConnected) return "Connect to the local server to start the quiz.";
    if (!phoneSessionStarted) return "Open the participant lobby and have every team press Ready.";
    if (index !== 0 || state.round1.current !== 0) return "Return to the first question to start the quiz.";
    if (!allTeamsReady()) return "Waiting for every team to connect and press Ready.";
    return "";
  }

  function updateTimerGate() {
    const button = $("#question-timer-toggle");
    const message = $("#question-timer-gate");
    if (!button || !message || state.currentRound >= 4) return;
    const timer = state.roundTimers[state.currentRound];
    const reason = timer.running ? "" : timerGateMessage(state.currentRound);
    button.disabled = timer.expired || Boolean(reason);
    message.textContent = reason;
    message.hidden = !reason;
  }

  function renderPhoneSession() {
    phoneSession.hidden = false;
    if (!phoneHostToken) {
      phoneSession.innerHTML = "<strong>Phone play is offline.</strong> On Windows, double-click Start Familiyquiz in the Quizapp folder to start the server. Export existing quizzes under My quizzes first, then import them on the server page.";
      return;
    }
    if (!phoneConnected) {
      phoneSession.innerHTML = `<strong>Phone view unavailable.</strong> ${escapeHtml(phoneError)} Check the server window for the current quizmaster link.`;
      return;
    }
    const addresses = phoneUrls.length ? phoneUrls.map((url, index) => `${phoneUrls.length > 1 && phoneAdapters[index] ? `${escapeHtml(phoneAdapters[index].name)}: ` : ""}<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`).join(" or ") : "";
    const otherOpen = phoneSession.querySelector("details")?.open;
    const otherAddresses = phoneOtherUrls.length ? `<details ${otherOpen ? "open" : ""}><summary>Other network addresses</summary>${phoneOtherUrls.map(item => `<div>${escapeHtml(item.name)}: <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a></div>`).join("")}</details>` : "";
    const teams = phoneSessionStarted && phoneLobbyState && phoneLobbyState.sessionId === phoneSessionId
      ? `<p>${phoneLobbyState.teams.map(team => `${escapeHtml(team.name)}: ${team.ready ? "ready" : team.taken ? "not ready" : "not connected"}`).join(" · ")}</p>` : "";
    phoneSession.innerHTML = `<strong>${phoneQuizStarted ? "Quiz is live." : phoneSessionStarted ? "Participant lobby open." : "Ready to open the lobby."}</strong> ${addresses ? `Share ${addresses} with teams on the same Wi-Fi.` : ""} ${phoneSessionStarted ? "One device can select each team." : "Open the lobby so teams can select their team and press Ready."}
      ${phoneNetworkNotice ? `<p>${escapeHtml(phoneNetworkNotice)}</p>` : ""}${otherAddresses}${teams}<div class="play-controls quizmaster-only"><button class="button button-small" type="button" data-action="${phoneSessionStarted ? "end-phone-session" : "start-phone-session"}">${phoneSessionStarted ? "End participant session" : "Open participant lobby"}</button></div>`;
  }

  function publishPhoneState() {
    if (!phoneHostToken) return;
    phonePending = JSON.stringify(participantState());
    if (!phonePublishing && !phonePublishTimer) {
      phonePublishTimer = setTimeout(flushPhoneState, 75);
    }
  }

  async function flushPhoneState() {
    phonePublishTimer = undefined;
    if (phonePublishing || !phonePending) return;
    phonePublishing = true;
    const payload = phonePending;
    phonePending = null;
    try {
      const response = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Quizmaster-Token": phoneHostToken },
        body: payload
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || `Server returned ${response.status}.`);
      }
      phoneConnected = true;
    } catch (error) {
      console.error("Could not update the participant view.", error);
      phoneConnected = false;
      phoneError = error instanceof TypeError ? "Cannot reach the local server." : error.message;
    } finally {
      phonePublishing = false;
      renderPhoneSession();
      updateTimerGate();
      if (phonePending) publishPhoneState();
    }
  }

  if (phoneHostToken) {
    const phoneEvents = new EventSource("/api/events");
    phoneEvents.onmessage = event => {
      try {
        const update = JSON.parse(event.data);
        phoneLobbyState = update && update.sessionId === phoneSessionId && phoneSessionStarted ? update : null;
        if (phoneLobbyState && phoneLobbyState.phase === "live" && !phoneQuizStarted) {
          phoneQuizStarted = true;
          sessionStorage.setItem(phoneQuizStartedKey, phoneSessionId);
        }
        let namesChanged = false;
        for (const change of phoneLobbyState && phoneLobbyState.nameUpdates || []) {
          const team = state.teams.find(item => item.id === change.id);
          if (!team || change.revision <= (appliedNameRevisions.get(change.id) || 0)) continue;
          appliedNameRevisions.set(change.id, change.revision);
          team.name = change.name;
          namesChanged = true;
          const cardName = $(`[data-team-card="${CSS.escape(team.id)}"] .team-name-display`);
          if (cardName) cardName.textContent = team.name;
          $$("select option").filter(option => option.value === team.id).forEach(option => { option.textContent = team.name; });
          $$(`[data-field="team-name"][data-team="${CSS.escape(team.id)}"], [data-field="config-team-name"][data-team="${CSS.escape(team.id)}"]`).forEach(input => {
            if (input !== document.activeElement) input.value = team.name;
          });
        }
        if (namesChanged) saveState();
        renderPhoneSession();
        updateTimerGate();
      } catch (error) {
        console.error("Could not read the participant lobby update.", error);
        phoneLobbyState = null;
        renderPhoneSession();
        updateTimerGate();
      }
    };
    phoneEvents.onerror = () => {
      phoneLobbyState = null;
      renderPhoneSession();
      updateTimerGate();
    };
    fetch("/api/info").then(response => {
      if (!response.ok) throw new Error(`Server returned ${response.status}`);
      return response.json();
    }).then(info => {
      if (!Array.isArray(info.participantUrls) || !Array.isArray(info.participantAdapters) || !Array.isArray(info.otherParticipantUrls) || typeof info.networkNotice !== "string") {
        throw new Error("The server returned an invalid network address list.");
      }
      phoneUrls = info.participantUrls;
      phoneAdapters = info.participantAdapters;
      phoneOtherUrls = info.otherParticipantUrls;
      phoneNetworkNotice = info.networkNotice;
      renderPhoneSession();
    }).catch(error => {
      console.error("Could not load participant addresses.", error);
      phoneNetworkNotice = "Could not load participant addresses. Restart the local server and refresh this page.";
      renderPhoneSession();
    });
    setInterval(publishPhoneState, 5000);
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return newState();
      return restoreState(JSON.parse(saved));
    } catch (error) {
      console.error("Could not read the saved Familiyquiz data.", error);
      return newState();
    }
  }

  function restoreState(parsed) {
      const defaults = newState();
      const restored = { ...defaults, ...parsed };
      restored.quizName = typeof parsed.quizName === "string" && parsed.quizName.trim() ? parsed.quizName : defaults.quizName;
      restored.currentQuizId = typeof parsed.currentQuizId === "string" ? parsed.currentQuizId : null;
      restored.roundPoints = restoreRoundPoints(parsed.roundPoints);
      restored.teams = Array.isArray(parsed.teams) && parsed.teams.length >= 2 ? parsed.teams : defaults.teams;
      restored.teams = restored.teams.map((team, index) => ({
        id: typeof team.id === "string" ? team.id : `team-${index + 1}`,
        name: typeof team.name === "string" ? team.name : `Team ${index + 1}`,
        score: Number.isFinite(team.score) ? team.score : 0
      }));
      restored.round1 = { ...defaults.round1, ...parsed.round1 };
      restored.round1.limit = PERFECT_SQUARES.includes(Number(restored.round1.limit)) ? Number(restored.round1.limit) : 16;
      restored.round1.questions = Array.isArray(restored.round1.questions) ? restored.round1.questions.slice(0, restored.round1.limit) : defaults.round1.questions;
      while (restored.round1.questions.length < restored.round1.limit) restored.round1.questions.push({ prompt: "", answer: "" });
      restored.round1.current = clampIndex(restored.round1.current, restored.round1.limit);
      restored.round2 = { ...defaults.round2, ...parsed.round2, themes: { ...defaults.round2.themes, ...(parsed.round2 && parsed.round2.themes) } };
      restored.round3 = restoreWordlinker(parsed.round3, restored.teams);
      restored.round4 = restorePiclinker(parsed.round4, restored.teams);
      restored.round5 = { ...defaults.round5, ...parsed.round5, running: false };
      restored.round5.themes = restoreFinalThemes(parsed.round5, restored.teams);
      restored.round5.media = restoreFinalMedia(parsed.round5, restored.teams);
      restored.round5.associations = restoreFinalAssociations(parsed.round5, restored.teams);
      restored.round5.found = Object.fromEntries(restored.teams.map(team => {
        const found = parsed.round5 && parsed.round5.found && parsed.round5.found[team.id];
        return [team.id, Array.isArray(found) ? [...new Set(found.filter(index => Number.isInteger(index) && index >= 0 && index < FINAL_ASSOCIATIONS))] : []];
      }));
      restored.round5.answers = Object.fromEntries(restored.teams.map(team => {
        const answers = parsed.round5 && parsed.round5.answers && parsed.round5.answers[team.id];
        return [team.id, Array.isArray(answers) ? answers.filter(answer => typeof answer === "string") : []];
      }));
      restored.round5.reveal = false;
      delete restored.round5.theme;
      if (!restored.teams.some(team => team.id === restored.round5.activeTeamId)) restored.round5.activeTeamId = restored.teams[0].id;
      restored.round5.seconds = clampNumber(restored.round5.seconds, 10, 300, 60);
      restored.round5.turns = restoreFinalTurns(parsed.round5, restored.teams, restored.round5.seconds, restored.round5.activeTeamId);
      restored.round5.started = typeof (parsed.round5 && parsed.round5.started) === "boolean" ? parsed.round5.started : parsed.currentRound === 4 || Object.values(restored.round5.found).some(found => found.length > 0) || Object.values(restored.round5.answers || {}).some(answers => Array.isArray(answers) && answers.length > 0);
      restored.round5.timeoutNotice = typeof restored.round5.timeoutNotice === "string" ? restored.round5.timeoutNotice : "";
      delete restored.round5.remaining;
      restored.currentRound = clampIndex(restored.currentRound, ROUNDS.length);
      restored.roundTimers = restoreRoundTimers(parsed.roundTimers, restored);
      if (!restored.teams.some(team => team.id === restored.selectedTeamId)) restored.selectedTeamId = restored.teams[0].id;
      return restored;
  }

  function normalizeArray(value, length) {
    const result = Array.isArray(value) ? value.slice(0, length) : [];
    while (result.length < length) result.push("");
    return result;
  }

  function roundClueKey(quiz, index) {
    if (index === 0) return String(quiz.round1.current);
    if (index === 1) return quiz.round2.activeThemeId;
    if (index === 2) return quiz.round3.activeTeamId;
    const owner = quiz.round4.activeTeamId;
    return `${owner}:${quiz.round4.sets[owner].current}`;
  }

  function restoreRoundTimers(saved, quiz) {
    return Array.from({ length: 4 }, (_, index) => {
      const source = Array.isArray(saved) && saved[index] ? saved[index] : {};
      const seconds = Number.isInteger(source.seconds) && source.seconds >= 1 && source.seconds <= 3600 ? source.seconds : 60;
      const key = roundClueKey(quiz, index);
      if (source.key !== key) return emptyRoundTimer(key, seconds);
      const remaining = clampNumber(source.remaining, 0, 3600, seconds);
      return { key, seconds, remaining, running: false, expired: remaining === 0 || Boolean(source.expired) };
    });
  }

  function restoreRoundPoints(saved) {
    return ROUNDS.map((_, index) => {
      const points = Array.isArray(saved) ? saved[index] : undefined;
      if (points === undefined) return 1;
      if (Number.isSafeInteger(points) && points >= 0) return points;
      console.warn(`Invalid saved point value for round ${index + 1}; using 1 point.`);
      return 1;
    });
  }

  function restoreFinalThemes(saved, teams) {
    const round = saved || {};
    const themes = round.themes && typeof round.themes === "object" ? round.themes : null;
    const legacyTheme = typeof round.theme === "string" ? round.theme : "";
    return Object.fromEntries(teams.map(team => [team.id, themes && typeof themes[team.id] === "string" ? themes[team.id] : themes ? "" : legacyTheme]));
  }

  function restoreFinalAssociations(saved, teams) {
    const associations = saved && saved.associations;
    return Object.fromEntries(teams.map(team => [team.id, normalizeArray(associations && associations[team.id], FINAL_ASSOCIATIONS).map(word => typeof word === "string" ? word : "")]));
  }

  function restoreFinalTurns(saved, teams, seconds, activeTeamId) {
    const round = saved || {};
    const ids = teams.map(team => team.id);
    return Object.fromEntries(teams.map(team => {
      const source = round.turns && round.turns[team.id];
      if (!source) {
        const turn = emptyFinalTurn(team.id, seconds);
        if (!round.turns && team.id === activeTeamId && Number.isFinite(round.remaining)) turn.remaining = clampNumber(round.remaining, 0, seconds, seconds);
        return [team.id, turn];
      }
      return [team.id, {
        guesserId: ids.includes(source.guesserId) ? source.guesserId : team.id,
        passed: Array.isArray(source.passed) ? [...new Set(source.passed.filter(id => ids.includes(id)))] : [],
        remaining: clampNumber(source.remaining, 0, seconds, seconds),
        finished: Boolean(source.finished)
      }];
    }));
  }

  function restoreFinalMedia(saved, teams) {
    const media = saved && saved.media;
    return Object.fromEntries(teams.map(team => {
      const item = media && media[team.id] ? media[team.id] : {};
      return [team.id, {
        type: ["text", "youtube", "file"].includes(item.type) ? item.type : "text",
        youtubeUrl: typeof item.youtubeUrl === "string" ? item.youtubeUrl : "",
        fileId: typeof item.fileId === "string" ? item.fileId : "",
        fileName: typeof item.fileName === "string" ? item.fileName : ""
      }];
    }));
  }

  function youtubeVideoId(value) {
    try {
      const url = new URL(value.trim());
      if (url.protocol !== "https:") return "";
      const host = url.hostname.toLowerCase();
      let id = "";
      if (host === "youtu.be") id = url.pathname.split("/")[1];
      else if (["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(host)) {
        const parts = url.pathname.split("/");
        id = url.pathname === "/watch" ? url.searchParams.get("v") : ["embed", "shorts", "live"].includes(parts[1]) ? parts[2] : "";
      }
      return typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    } catch (error) {
      if (error instanceof TypeError) return "";
      throw error;
    }
  }

  function videoDatabaseOperation(mode, operation) {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(VIDEO_DATABASE, 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore("videos");
      request.onblocked = () => {
        blocked = true;
        reject(new Error("Video storage is blocked by another open tab."));
      };
      request.onerror = () => reject(request.error || new Error("Could not open video storage."));
      request.onsuccess = () => {
        const db = request.result;
        if (blocked) {
          db.close();
          return;
        }
        db.onversionchange = () => db.close();
        let result;
        try {
          const transaction = db.transaction("videos", mode);
          const operationRequest = operation(transaction.objectStore("videos"));
          operationRequest.onsuccess = () => { result = operationRequest.result; };
          transaction.oncomplete = () => { db.close(); resolve(result); };
          transaction.onabort = () => { db.close(); reject(transaction.error || new Error("Video storage operation failed.")); };
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  }

  function finalThemeReady(teamId) {
    const round = state.round5;
    const media = round.media[teamId];
    if (media.type === "youtube") return Boolean(youtubeVideoId(media.youtubeUrl));
    if (media.type === "file") return state.currentRound === 4 && teamId === round.activeTeamId && finalVideoKey === finalVideoKeyFor(teamId, media) && finalVideoReady;
    return Boolean(round.themes[teamId].trim());
  }

  function finalVideoKeyFor(teamId, media) {
    return JSON.stringify([state.currentQuizId, teamId, media.type, media.youtubeUrl, media.fileId]);
  }

  function syncFinalVideo() {
    const teamId = state.round5.activeTeamId;
    const media = state.round5.media[teamId];
    const key = state.currentRound === 4 && media.type !== "text" ? finalVideoKeyFor(teamId, media) : "";
    if (key === finalVideoKey) return;
    finalVideoKey = key;
    finalVideoReady = false;
    if (finalVideoObjectUrl) URL.revokeObjectURL(finalVideoObjectUrl);
    finalVideoObjectUrl = "";
    finalVideo.replaceChildren();
    finalVideo.hidden = !key;
    if (!key) return;
    if (media.type === "youtube") {
      const id = youtubeVideoId(media.youtubeUrl);
      if (!id) {
        finalVideo.textContent = "Add a valid YouTube video link in quizmaster setup.";
        return;
      }
      const frame = document.createElement("iframe");
      frame.className = "final-video-player";
      frame.title = "Final associations video";
      frame.src = `https://www.youtube-nocookie.com/embed/${id}`;
      frame.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      frame.allowFullscreen = true;
      const link = document.createElement("a");
      link.href = `https://www.youtube.com/watch?v=${id}`;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Open on YouTube if embedding is unavailable";
      finalVideo.append(frame, link);
      return;
    }
    if (!media.fileId) {
      finalVideo.textContent = "Add a video file in quizmaster setup.";
      return;
    }
    finalVideo.textContent = "Loading video…";
    videoDatabaseOperation("readonly", store => store.get(media.fileId)).then(file => {
      if (finalVideoKey !== key) return;
      if (!(file instanceof Blob)) throw new Error("This video file is missing from this browser's storage.");
      finalVideoObjectUrl = URL.createObjectURL(file);
      const video = document.createElement("video");
      video.className = "final-video-player";
      video.controls = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        if (finalVideoKey !== key) return;
        finalVideoReady = true;
        syncFinalAssociationButtons();
      };
      video.onerror = () => {
        if (finalVideoKey !== key) return;
        finalVideoReady = false;
        const message = document.createElement("p");
        message.textContent = "This video could not be played. Try a video format supported by your browser.";
        finalVideo.append(message);
        showToast("This video could not be played. Try a video format supported by your browser.");
        syncFinalAssociationButtons();
      };
      video.src = finalVideoObjectUrl;
      finalVideo.replaceChildren(video);
    }).catch(error => {
      if (finalVideoKey !== key) return;
      console.error("Could not load the final associations video.", error);
      finalVideo.textContent = "Could not load this video. Check browser storage or select the file again.";
      showToast("Could not load this team's video.");
      syncFinalAssociationButtons();
    });
  }

  function restoreWordPuzzle(saved, defaultTeamId, teamIds) {
    const round = saved || {};
    const legacyGroup = {
      theme: round.theme,
      linkedWords: round.linkedWords,
      solved: round.solved,
      solvedBy: round.solved ? round.guesserId : null
    };
    const groups = Array.isArray(round.groups) ? round.groups : [legacyGroup];
    return {
      words: normalizeArray(round.words, 12).map(word => typeof word === "string" ? word : ""),
      groups: Array.from({ length: 3 }, (_, index) => {
        const group = groups[index] || emptyWordGroup();
        return {
          theme: typeof group.theme === "string" ? group.theme : "",
          linkedWords: normalizeArray(group.linkedWords, 4).map(word => typeof word === "string" ? word : ""),
          solved: Boolean(group.solved),
          solvedBy: typeof group.solvedBy === "string" ? group.solvedBy : null
        };
      }),
      guesserId: teamIds.includes(round.guesserId) ? round.guesserId : defaultTeamId,
      passed: Array.isArray(round.passed) ? round.passed.filter(id => teamIds.includes(id)) : [],
      reveal: Boolean(round.reveal)
    };
  }

  function restoreWordlinker(saved, teams) {
    const round = saved || {};
    const teamIds = teams.map(team => team.id);
    const hasPuzzles = round.puzzles && typeof round.puzzles === "object";
    return {
      activeTeamId: teamIds.includes(round.activeTeamId) ? round.activeTeamId : teamIds[0],
      puzzles: Object.fromEntries(teams.map((team, index) => [
        team.id,
        restoreWordPuzzle(hasPuzzles ? round.puzzles[team.id] : index === 0 ? round : null, team.id, teamIds)
      ]))
    };
  }

  function resetWordPuzzle(puzzle, teamId) {
    puzzle.guesserId = teamId;
    puzzle.passed = [];
    puzzle.groups.forEach(group => { group.solved = false; group.solvedBy = null; });
    puzzle.reveal = false;
  }

  function restorePiclinker(saved, teams) {
    const round = saved || {};
    const ids = teams.map(team => team.id);
    const hasSets = round.sets && typeof round.sets === "object";
    return {
      activeTeamId: ids.includes(round.activeTeamId) ? round.activeTeamId : ids[0],
      sets: Object.fromEntries(teams.map((team, index) => {
        const source = (hasSets ? round.sets[team.id] : index === 0 ? round : null) || {};
        const pictures = Array.isArray(source.pictures) ? source.pictures : [];
        return [team.id, {
          pictures,
          current: clampIndex(source.current, Math.max(pictures.length, 1)),
          guesserId: ids.includes(source.guesserId) ? source.guesserId : team.id,
          solved: Array.isArray(source.solved) ? source.solved.filter(i => Number.isInteger(i) && i >= 0 && i < pictures.length) : [],
          revealed: Boolean(source.revealed)
        }];
      }))
    };
  }

  function resetPictureSet(set, teamId) {
    set.current = 0;
    set.guesserId = teamId;
    set.solved = [];
    set.revealed = false;
  }

  function clampIndex(value, length) {
    const index = Number.isInteger(value) ? value : 0;
    return Math.max(0, Math.min(index, Math.max(0, length - 1)));
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
  }

  function saveState(publish = true) {
    syncQuestionTimers();
    saveIndicator.textContent = "Saving...";
    saveIndicator.classList.add("unsaved");
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      saveIndicator.textContent = "Saved on this device";
      saveIndicator.classList.remove("unsaved");
      if (publish) publishPhoneState();
      return true;
    } catch (error) {
      console.error("Could not save Familiyquiz data to this device.", error);
      saveIndicator.textContent = "Save failed";
      showToast("This device could not save the latest changes. Free some browser storage and try again.");
      return false;
    }
  }

  function showToast(message) {
    toast.textContent = message;
    if (configurationDialog.open) $("#configuration-status").textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("visible"), 3500);
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function teamById(id) {
    return state.teams.find(team => team.id === id) || state.teams[0];
  }

  function teamOptions(selectedId) {
    return state.teams.map(team => `<option value="${escapeHtml(team.id)}" ${team.id === selectedId ? "selected" : ""}>${escapeHtml(team.name)}</option>`).join("");
  }

  function chooseLowestScoringTeam() {
    return [...state.teams].sort((a, b) => a.score - b.score || state.teams.indexOf(a) - state.teams.indexOf(b))[0].id;
  }

  function lowestEligibleTeam(excludedIds) {
    return state.teams.filter(team => !excludedIds.includes(team.id))
      .sort((a, b) => a.score - b.score || state.teams.indexOf(a) - state.teams.indexOf(b))[0];
  }

  function addScore(teamId, points = 1) {
    const team = teamById(teamId);
    if (!team) return false;
    if (team.score + points > Number.MAX_SAFE_INTEGER) {
      showToast("Cannot award points: the team's score would exceed the maximum supported value.");
      return false;
    }
    team.score = Math.max(0, team.score + points);
    saveState();
    return true;
  }

  function pointLabel(points) {
    return `${points} point${points === 1 ? "" : "s"}`;
  }

  function render() {
    document.body.classList.toggle("projection-mode", Boolean(state.projection));
    $("#projection-toggle").textContent = state.projection ? "Exit projection" : "Projection mode";
    renderNav();
    renderHeading();
    renderScoreboard();
    renderRound();
  }

  function renderNav() {
    nav.innerHTML = ROUNDS.map((round, index) => `
      <button class="nav-item ${state.currentRound === index ? "active" : ""}" type="button" data-action="go-round" data-round="${index}" aria-current="${state.currentRound === index ? "page" : "false"}">
        <span class="nav-number">${String(index + 1).padStart(2, "0")}</span>
        <span class="nav-copy"><span class="nav-name">${escapeHtml(round.title)}</span><span class="nav-short">${escapeHtml(round.short)}</span></span>
      </button>`).join("");
  }

  function renderHeading() {
    const round = ROUNDS[state.currentRound];
    heading.innerHTML = `<div class="heading-topline">${escapeHtml(state.quizName)} · ${String(state.currentRound + 1).padStart(2, "0")} / 05</div>
      <h1>${escapeHtml(round.title)}</h1><p class="heading-description">${escapeHtml(round.description)}</p>`;
  }

  function renderScoreboard() {
    const highest = Math.max(...state.teams.map(team => team.score));
    scoreboard.innerHTML = state.teams.map(team => `
      <article class="team-card ${team.score === highest && highest > 0 ? "leader" : ""}" data-team-card="${escapeHtml(team.id)}">
        <span class="team-name-display" title="${escapeHtml(team.name)}">${escapeHtml(team.name)}</span>
        <span class="team-score"><strong>${team.score}</strong><span>pts</span></span>
      </article>`).join("");
    teamControls.innerHTML = `${state.teams.map(team => `
      <div class="team-edit">
        <input class="input" type="text" maxlength="28" aria-label="Name for ${escapeHtml(team.name)}" value="${escapeHtml(team.name)}" data-field="team-name" data-team="${escapeHtml(team.id)}">
        <button class="button button-quiet button-small" type="button" data-action="score-down" data-team="${escapeHtml(team.id)}" aria-label="Remove one point from ${escapeHtml(team.name)}">-1</button>
        <button class="button button-quiet button-small" type="button" data-action="score-up" data-team="${escapeHtml(team.id)}" aria-label="Add one point to ${escapeHtml(team.name)}">+1</button>
        ${state.teams.length > 2 ? `<button class="button button-quiet button-small" type="button" data-action="remove-team" data-team="${escapeHtml(team.id)}" aria-label="Remove ${escapeHtml(team.name)}">Remove</button>` : ""}
      </div>`).join("")}
      ${state.teams.length < 8 ? `<button class="button button-secondary button-small" type="button" data-action="add-team">+ Add team</button>` : ""}`;
  }

  function roundHero(index, pills = []) {
    const round = ROUNDS[index];
    return `<section class="round-hero"><div class="eyebrow">ROUND ${String(index + 1).padStart(2, "0")}</div>
      <h2>${escapeHtml(round.title)}</h2><p>${escapeHtml(round.description)}</p>
      ${pills.length ? `<div class="round-meta">${pills.map(pill => `<span class="meta-pill">${escapeHtml(pill)}</span>`).join("")}</div>` : ""}</section>`;
  }

  function setupDetails(title, body, open = false) {
    return `<details class="card details-card" ${open ? "open" : ""}><summary>${escapeHtml(title)}<span class="field-hint">Quizmaster only</span></summary><div class="details-inner">${body}</div></details>`;
  }

  function renderRound() {
    const renderers = [renderRoundOne, renderRoundTwo, renderRoundThree, renderRoundFour, renderRoundFive];
    syncFinalVideo();
    content.innerHTML = renderers[state.currentRound]();
  }

  function renderConfiguration() {
    configurationNav.innerHTML = CONFIG_TABS.map(tab => `
      <button class="config-nav-item ${configurationTab === tab.id ? "active" : ""}" type="button" data-action="config-tab" data-tab="${tab.id}" aria-current="${configurationTab === tab.id ? "page" : "false"}">${escapeHtml(tab.label)}</button>
    `).join("");
    const renderers = {
      quiz: renderConfigQuiz,
      round1: renderConfigRoundOne,
      round2: renderConfigRoundTwo,
      round3: renderConfigRoundThree,
      round4: renderConfigRoundFour,
      round5: renderConfigRoundFive,
      timers: renderConfigTimers,
      scoring: renderConfigScoring,
      library: renderConfigLibrary
    };
    configurationPanel.innerHTML = renderers[configurationTab]();
  }

  function renderConfigQuiz() {
    const teams = state.teams.map((team, index) => `
      <div class="config-team-row">
        <input class="input" type="text" maxlength="28" aria-label="Name for team ${index + 1}" data-field="config-team-name" data-team="${escapeHtml(team.id)}" value="${escapeHtml(team.name)}" placeholder="Team ${index + 1}">
        <button class="button button-quiet button-small" type="button" data-action="remove-team" data-team="${escapeHtml(team.id)}" ${state.teams.length <= 2 ? "disabled" : ""}>Remove</button>
      </div>`).join("");
    return `<h3>Quiz & teams</h3><p>Name this quiz and set up the teams who will play. Scores are shared with the live scoreboard.</p>
      <section class="config-section">
        <div class="field"><label for="config-quiz-name">Quiz name</label><input class="input" id="config-quiz-name" data-field="config-quiz-name" maxlength="60" value="${escapeHtml(state.quizName)}" placeholder="e.g. Christmas Eve Quiz"></div>
      </section>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Teams</h4><p>Keep between 2 and 8 teams.</p></div><button class="button button-secondary button-small" type="button" data-action="add-team" ${state.teams.length >= 8 ? "disabled" : ""}>+ Add team</button></div>
        <div class="config-team-list">${teams}</div>
      </section>
      <div class="notice">Your edits save automatically. Use “My quizzes” to create another quiz or switch between quizzes.</div>`;
  }

  function renderConfigRoundOne() {
    const round = state.round1;
    const questions = round.questions.slice(0, round.limit);
    const items = questions.map((question, index) => `
      <details class="config-question-item" ${index === 0 ? "open" : ""}>
        <summary>Question ${index + 1}${question.prompt ? ` · ${escapeHtml(question.prompt.slice(0, 62))}` : " · Not written yet"}</summary>
        <div class="config-question-body">
          <div class="field"><label for="config-q-${index}">Question</label><textarea class="textarea" id="config-q-${index}" data-field="config-question-prompt" data-index="${index}" placeholder="Question to read aloud">${escapeHtml(question.prompt)}</textarea></div>
          <div class="field"><label for="config-a-${index}">Answer</label><textarea class="textarea" id="config-a-${index}" data-field="config-question-answer" data-index="${index}" placeholder="Quizmaster answer key">${escapeHtml(question.answer)}</textarea></div>
          <button class="button button-quiet button-small" type="button" data-action="remove-question" data-index="${index}" aria-label="Remove question ${index + 1}">Remove question</button>
        </div>
      </details>`).join("");
    const nextSquare = PERFECT_SQUARES.find(count => count > round.limit);
    return `<h3>To the power of 2</h3><p>Choose a perfect-square question limit. Award ${pointLabel(state.roundPoints[0])} at each multiple of its square root.</p>
      <section class="config-section">
        <div class="form-grid">
          <div class="field"><label for="config-question-limit">Question limit</label><select class="select" id="config-question-limit" data-field="config-question-limit">${PERFECT_SQUARES.map(count => `<option value="${count}" ${round.limit === count ? "selected" : ""}>${count} questions · ${Math.sqrt(count)} checkpoints</option>`).join("")}</select></div>
          <div class="field"><span class="field-label">Current checkpoint questions</span><div class="notice">${Array.from({ length: round.limit / Math.sqrt(round.limit) }, (_, index) => Math.sqrt(round.limit) * (index + 1)).join(", ")}</div></div>
        </div>
      </section>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Question list</h4><p>${questions.filter(question => question.prompt.trim()).length} written · ${round.limit} playable slots</p></div><button class="button button-secondary button-small" type="button" data-action="add-question" ${!nextSquare && questions.length >= round.limit ? "disabled" : ""}>+ Add question${questions.length >= round.limit && nextSquare ? ` (extend to ${nextSquare})` : ""}</button></div>
        <div class="config-question-list">${items || `<div class="config-empty">No questions yet. Add one to start building this round.</div>`}</div>
        <p class="field-hint">The playable maximum stays a perfect square. Removing a prompt leaves its slot blank; adding beyond the current limit extends to the next perfect square.</p>
      </section>`;
  }

  function renderConfigRoundTwo() {
    const teams = state.teams.map(team => {
      const theme = state.round2.themes[team.id] || emptyTheme();
      return `<div class="config-section">
        <div class="config-section-heading"><div><h4>${escapeHtml(team.name)}'s theme</h4><p>Four accepted associations for this theme.</p></div></div>
        <div class="field"><label for="config-r2-theme-${escapeHtml(team.id)}">Theme</label><input class="input" id="config-r2-theme-${escapeHtml(team.id)}" data-field="r2-theme" data-team="${escapeHtml(team.id)}" value="${escapeHtml(theme.theme)}" placeholder="Theme for ${escapeHtml(team.name)}"></div>
        <div class="config-association-fields" style="margin-top:10px">${[0, 1, 2, 3].map(index => `<div class="field"><label for="config-r2-answer-${escapeHtml(team.id)}-${index}">Association ${index + 1}</label><input class="input" id="config-r2-answer-${escapeHtml(team.id)}-${index}" data-field="r2-answer" data-team="${escapeHtml(team.id)}" data-index="${index}" value="${escapeHtml(theme.answers[index] || "")}" placeholder="Accepted answer"></div>`).join("")}</div>
      </div>`;
    }).join("");
    return `<h3>Associates</h3><p>Prepare a separate theme and four accepted answers for each team. The answer keys stay hidden during play until revealed.</p>${teams}`;
  }

  function renderConfigRoundThree() {
    if (!state.teams.some(team => team.id === configurationWordTeamId)) configurationWordTeamId = state.teams[0].id;
    const puzzle = state.round3.puzzles[configurationWordTeamId];
    return `<h3>Wordlinker</h3><p>Each team has its own grid. Enter 12 words and three groups of four linked words, each with its own theme.</p>
      <section class="config-section"><div class="field"><label for="config-word-team">Team's grid</label><select class="select" id="config-word-team" data-field="config-r3-team">${teamOptions(configurationWordTeamId)}</select></div></section>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Word grid</h4><p>Shown to players in row order.</p></div></div>
        <div class="config-word-grid">${puzzle.words.map((word, index) => `<div class="field"><label for="config-word-${index}">Word ${index + 1}</label><input class="input" id="config-word-${index}" data-field="config-r3-word" data-index="${index}" value="${escapeHtml(word)}" placeholder="Word ${index + 1}"></div>`).join("")}</div>
      </section>
      ${puzzle.groups.map((group, groupIndex) => `<section class="config-section">
        <div class="config-section-heading"><h4>Group ${groupIndex + 1}</h4></div>
        <div class="field"><label for="config-r3-theme-${groupIndex}">Group ${groupIndex + 1} theme</label><input class="input" id="config-r3-theme-${groupIndex}" data-field="config-r3-theme" data-group="${groupIndex}" value="${escapeHtml(group.theme)}" placeholder="Theme for these four words"></div>
        <div class="field"><span class="field-label">Four linked words</span><div class="config-association-fields">${group.linkedWords.map((word, index) => `<input class="input" aria-label="Group ${groupIndex + 1} linked word ${index + 1}" data-field="config-r3-linked" data-group="${groupIndex}" data-index="${index}" value="${escapeHtml(word)}" placeholder="Linked word ${index + 1}">`).join("")}</div></div>
      </section>`).join("")}`;
  }

  function renderConfigRoundFour() {
    if (!state.teams.some(team => team.id === configurationPictureTeamId)) configurationPictureTeamId = state.teams[0].id;
    const set = state.round4.sets[configurationPictureTeamId];
    const pictures = set.pictures.map((picture, index) => `
      <div class="config-picture-row">
        ${picture.image ? `<img class="config-picture-thumb" src="${escapeHtml(picture.image)}" alt="Picture ${index + 1}">` : `<div class="config-picture-thumb" aria-hidden="true"></div>`}
        <div class="field"><label for="config-picture-answer-${index}">Picture ${index + 1} answer</label><input class="input" id="config-picture-answer-${index}" data-field="config-r4-answer" data-index="${index}" value="${escapeHtml(picture.answer || "")}" placeholder="Who or what is pictured?"></div>
        <button class="button button-quiet button-small" type="button" data-action="remove-picture" data-index="${index}" aria-label="Remove picture ${index + 1}">Remove</button>
      </div>`).join("");
    return `<h3>Piclinker</h3><p>Each team needs its own set of 10 pictures. Images are resized and stored in this browser.</p>
      <section class="config-section"><div class="field"><label for="config-picture-team">Team's pictures</label><select class="select" id="config-picture-team" data-field="config-r4-team">${teamOptions(configurationPictureTeamId)}</select></div></section>
      <section class="config-section">
        <div class="field"><label for="config-picture-upload">Add picture files</label><input class="input" id="config-picture-upload" type="file" accept="image/*" multiple ${set.pictures.length >= PICTURES_PER_TEAM ? "disabled" : ""}><span class="field-hint">Add up to 10 pictures and an answer for each.</span></div>
      </section>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Picture sequence</h4><p>${set.pictures.length} / ${PICTURES_PER_TEAM} pictures${set.pictures.length > PICTURES_PER_TEAM ? " — remove extra pictures to play." : "."}</p></div></div>
        ${pictures ? `<div class="config-picture-list">${pictures}</div>` : `<div class="config-empty">No pictures added. Choose image files above to build this round.</div>`}
      </section>`;
  }

  function renderConfigRoundFive() {
    return `<h3>Final associations</h3><p>Set a theme and five associations for each team. Teams receiving a passed theme get one third of the original time.</p>
      <section class="config-section">
        <div class="field"><label for="config-r5-seconds">Original team time in seconds (10–300)</label><input class="input" id="config-r5-seconds" data-field="config-r5-seconds" type="number" min="10" max="300" step="5" value="${state.round5.seconds}"></div>
      </section>
      <section class="config-section">
        <div class="config-section-heading"><h4>Team themes</h4></div>
        ${state.teams.map(team => `<div class="field"><label for="config-r5-media-${escapeHtml(team.id)}">${escapeHtml(team.name)}'s theme type</label><select class="select" id="config-r5-media-${escapeHtml(team.id)}" data-field="config-r5-media" data-team="${escapeHtml(team.id)}">
            <option value="text" ${state.round5.media[team.id].type === "text" ? "selected" : ""}>Text</option><option value="youtube" ${state.round5.media[team.id].type === "youtube" ? "selected" : ""}>YouTube video</option><option value="file" ${state.round5.media[team.id].type === "file" ? "selected" : ""}>Video file</option></select></div>
          ${state.round5.media[team.id].type === "text" ? `<div class="field"><label for="config-r5-theme-${escapeHtml(team.id)}">${escapeHtml(team.name)}'s theme</label><input class="input" id="config-r5-theme-${escapeHtml(team.id)}" data-field="config-r5-theme" data-team="${escapeHtml(team.id)}" value="${escapeHtml(state.round5.themes[team.id])}" placeholder="Theme for ${escapeHtml(team.name)}"></div>` : state.round5.media[team.id].type === "youtube" ? `<div class="field"><label for="config-r5-youtube-${escapeHtml(team.id)}">YouTube link for ${escapeHtml(team.name)}</label><input class="input" type="url" id="config-r5-youtube-${escapeHtml(team.id)}" data-field="config-r5-youtube" data-team="${escapeHtml(team.id)}" value="${escapeHtml(state.round5.media[team.id].youtubeUrl)}" placeholder="https://www.youtube.com/watch?v=..."><span class="field-hint">YouTube requires an internet connection and may restrict embedding.</span></div>` : `<div class="field"><label for="config-r5-video-${escapeHtml(team.id)}">Video file for ${escapeHtml(team.name)}</label><input class="input" type="file" accept="video/*" id="config-r5-video-${escapeHtml(team.id)}" data-field="config-r5-video" data-team="${escapeHtml(team.id)}"><span class="field-hint">${state.round5.media[team.id].fileName ? `Selected: ${escapeHtml(state.round5.media[team.id].fileName)}` : "No video selected."} Stored in this browser.</span>${state.round5.media[team.id].fileId ? `<button class="button button-quiet button-small" type="button" data-action="remove-final-video" data-team="${escapeHtml(team.id)}">Remove video</button>` : ""}</div>`}
          <div class="config-association-fields">${state.round5.associations[team.id].map((word, index) => `<div class="field"><label for="config-r5-answer-${escapeHtml(team.id)}-${index}">${escapeHtml(team.name)} association ${index + 1}</label><input class="input" id="config-r5-answer-${escapeHtml(team.id)}-${index}" data-field="config-r5-association" data-team="${escapeHtml(team.id)}" data-index="${index}" value="${escapeHtml(word)}" placeholder="Association ${index + 1}"></div>`).join("")}</div>`).join("")}
      </section>`;
  }

  function renderConfigTimers() {
    const units = ["per question", "per theme", "per grid", "per picture"];
    return `<h3>Timers</h3><p>Set the duration for each round. The quizmaster starts timers manually; changing a duration resets that round's timer.</p>
      <section class="config-section">${state.roundTimers.map((timer, index) => `<div class="field"><label for="round-timer-seconds-${index}">${escapeHtml(ROUNDS[index].title)} — seconds ${units[index]} (1–3600)</label><input class="input" type="number" id="round-timer-seconds-${index}" data-field="config-timer-seconds" data-index="${index}" min="1" max="3600" step="1" value="${timer.seconds}"></div>`).join("")}
        <div class="field"><label for="config-r5-seconds">Final associations — original team time in seconds (10–300)</label><input class="input" type="number" id="config-r5-seconds" data-field="config-r5-seconds" min="10" max="300" step="5" value="${state.round5.seconds}"><span class="field-hint">Passing teams still receive one third of this time.</span></div>
      </section>`;
  }

  function renderConfigScoring() {
    const descriptions = ["Per checkpoint", "Per association", "Per group", "Per picture", "Starting value (doubles per correct answer)"];
    return `<h3>Scoring</h3><p>Choose the points awarded for each correct answer in a round. Changes apply to future awards, not existing scores.</p>
      <section class="config-section">${ROUNDS.map((round, index) => `<div class="field"><label for="round-points-${index}">${escapeHtml(round.title)} — ${descriptions[index]}</label><input class="input" type="number" id="round-points-${index}" data-field="config-round-points" data-index="${index}" min="0" max="${Number.MAX_SAFE_INTEGER}" step="1" value="${state.roundPoints[index]}"></div>`).join("")}</section>`;
  }

  function readQuizLibrary() {
    try {
      const stored = localStorage.getItem(LIBRARY_KEY);
      if (!stored) return [];
      const parsed = JSON.parse(stored);
      if (!Array.isArray(parsed)) throw new Error("Saved quiz library has an invalid format.");
      if (!parsed.every(item => item && typeof item.id === "string" && typeof item.name === "string" && (item.config || item.state))) {
        throw new Error("Saved quiz library contains an invalid entry.");
      }
      return parsed;
    } catch (error) {
      console.error("Could not read the saved quiz library.", error);
      showToast("The saved quiz list could not be read from this browser.");
      return null;
    }
  }

  function renderConfigLibrary() {
    const quizzes = readQuizLibrary();
    if (!quizzes) return `<h3>My quizzes</h3><div class="notice">Your quiz library could not be read. No changes were made to it.</div>`;
    const items = quizzes.map(quiz => {
      const updated = quiz.updatedAt ? new Date(quiz.updatedAt).toLocaleString() : "Saved on this device";
      const active = quiz.id === state.currentQuizId;
      return `<article class="config-library-item">
        <div><strong>${escapeHtml(active ? state.quizName : quiz.name)}</strong><span>${active ? "Currently open · " : ""}Updated ${escapeHtml(updated)}</span></div>
        <div class="config-library-actions">
          <button class="button button-secondary button-small" type="button" data-action="load-quiz" data-quiz="${escapeHtml(quiz.id)}" ${active ? "disabled" : ""}>${active ? "Open" : "Switch to quiz"}</button>
          <button class="button button-quiet button-small" type="button" data-action="delete-quiz" data-quiz="${escapeHtml(quiz.id)}" ${active ? 'disabled title="Switch to another quiz before deleting this one"' : ""}>Delete</button>
        </div>
      </article>`;
    }).join("");
    const currentSaved = state.currentQuizId && quizzes.some(quiz => quiz.id === state.currentQuizId);
    return `<h3>My quizzes</h3><p>Create multiple quizzes and switch between them. Each quiz keeps its questions, pictures, teams, scores, and progress on this device.</p>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Currently open</h4><p>${escapeHtml(state.quizName)}${currentSaved ? "" : " · Not yet in the list"}</p></div><button class="button button-secondary button-small" type="button" data-action="save-quiz">Save current quiz</button></div>
        <div class="field"><label for="new-quiz-name">Name for a new quiz</label><div class="inline-field"><input class="input" id="new-quiz-name" maxlength="60" placeholder="e.g. Christmas 2027"><button class="button" type="button" data-action="new-quiz">Create new quiz</button></div></div>
      </section>
      <section class="config-section"><div class="config-section-heading"><div><h4>Your quizzes</h4><p>${quizzes.length} quiz${quizzes.length === 1 ? "" : "zes"} in this browser.</p></div></div>
        ${items ? `<div class="config-library-list">${items}</div>` : `<div class="config-empty">Save your current quiz or create another quiz to start your list.</div>`}
      </section>
      <section class="config-section">
        <div class="config-section-heading"><div><h4>Move quizzes to the Wi-Fi server</h4><p>Export from your existing quizmaster page, then import on the local server. Your saved quizzes, current progress, pictures, and local videos are included.</p></div></div>
        <button class="button button-secondary" type="button" data-action="export-quizzes">Export quizzes</button>
        <div class="field"><label for="import-quizzes">Import exported quizzes</label><input class="input" type="file" id="import-quizzes" accept=".json,application/json"></div>
      </section>`;
  }

  function backupMediaRoots(current, quizzes) {
    return [current, ...quizzes.map(quiz => quiz.state || quiz.config)];
  }

  function backupMediaItems(current, quizzes) {
    return backupMediaRoots(current, quizzes).flatMap(root => Object.values(root && root.round5 && root.round5.media || {}))
      .filter(media => media && typeof media.fileId === "string" && media.fileId);
  }

  function blobAsDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error("Could not read a video."));
      reader.readAsDataURL(blob);
    });
  }

  async function exportQuizzes() {
    const quizzes = readQuizLibrary();
    if (!quizzes) return;
    try {
      const current = JSON.parse(JSON.stringify(state));
      current.round5.running = false;
      current.roundTimers.forEach((timer, index) => {
        timer.remaining = currentQuestionSeconds(state.roundTimers[index]);
        timer.running = false;
      });
      const videoIds = [...new Set(backupMediaItems(current, quizzes).map(media => media.fileId))];
      const videos = [];
      for (const id of videoIds) {
        const blob = await videoDatabaseOperation("readonly", store => store.get(id));
        if (!(blob instanceof Blob)) throw new Error("A referenced local video is missing from this browser.");
        videos.push({ id, data: await blobAsDataUrl(blob) });
      }
      const backup = new Blob([JSON.stringify({ format: "familiyquiz-backup-v1", current, quizzes, videos })], { type: "application/json" });
      const url = URL.createObjectURL(backup);
      const link = document.createElement("a");
      link.href = url;
      link.download = "familiyquiz-backup.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Quiz backup downloaded. Import it on the quizmaster server page.");
    } catch (error) {
      console.error("Could not export quizzes.", error);
      showToast(`Could not export quizzes: ${error.message}`);
    }
  }

  async function importQuizzes(file) {
    const writtenVideoIds = [];
    try {
      const backup = JSON.parse(await file.text());
      if (!backup || backup.format !== "familiyquiz-backup-v1" || !backup.current ||
          !Array.isArray(backup.current.teams) || backup.current.teams.length < 2 ||
          !Array.isArray(backup.quizzes) || !Array.isArray(backup.videos) ||
          !backup.quizzes.every(quiz => quiz && typeof quiz.id === "string" && typeof quiz.name === "string" && (quiz.state || quiz.config))) {
        throw new Error("This is not a valid Familiyquiz backup.");
      }
      const existing = readQuizLibrary();
      if (!existing) return;
      const media = backupMediaItems(backup.current, backup.quizzes);
      const videoMap = new Map();
      for (const video of backup.videos) {
        if (!video || typeof video.id !== "string" || videoMap.has(video.id) ||
            typeof video.data !== "string" || !/^data:video\/[^,]*;base64,/i.test(video.data)) {
          throw new Error("The backup contains an invalid video.");
        }
        videoMap.set(video.id, { id: crypto.randomUUID(), data: video.data });
      }
      if (media.some(item => !videoMap.has(item.fileId))) throw new Error("A video referenced by this backup is missing.");
      const quizMap = new Map();
      backup.quizzes.forEach(quiz => {
        if (quizMap.has(quiz.id)) throw new Error("The backup contains duplicate quiz IDs.");
        quizMap.set(quiz.id, crypto.randomUUID());
      });
      if (!window.confirm("Import these quizzes? Your current quiz will be saved in the library, and the imported current quiz will open.")) return;
      for (const video of videoMap.values()) {
        const response = await fetch(video.data);
        if (!response.ok) throw new Error("Could not read an imported video.");
        const blob = await response.blob();
        await videoDatabaseOperation("readwrite", store => store.put(blob, video.id));
        writtenVideoIds.push(video.id);
      }
      media.forEach(item => { item.fileId = videoMap.get(item.fileId).id; });
      backup.quizzes.forEach(quiz => {
        const id = quizMap.get(quiz.id);
        quiz.id = id;
        if (quiz.state) quiz.state.currentQuizId = id;
      });
      backup.current.currentQuizId = quizMap.get(backup.current.currentQuizId) || null;
      const imported = restoreState(backup.current);
      if (state.round5.running) stopFinalTimer();
      stopQuestionTimer();
      const oldLibrary = localStorage.getItem(LIBRARY_KEY);
      const oldState = localStorage.getItem(STORAGE_KEY);
      const previousState = state;
      if (oldState) {
        const id = state.currentQuizId || crypto.randomUUID();
        const savedCurrent = { ...state, currentQuizId: id, round5: { ...state.round5, running: false } };
        const record = { id, name: state.quizName, updatedAt: new Date().toISOString(), state: savedCurrent };
        const index = existing.findIndex(quiz => quiz.id === id);
        if (index >= 0) existing[index] = record;
        else existing.push(record);
      }
      try {
        localStorage.setItem(LIBRARY_KEY, JSON.stringify([...existing, ...backup.quizzes]));
        if (!switchToState(imported)) throw new Error("The imported quiz could not be saved.");
      } catch (error) {
        if (oldLibrary === null) localStorage.removeItem(LIBRARY_KEY);
        else localStorage.setItem(LIBRARY_KEY, oldLibrary);
        if (oldState === null) localStorage.removeItem(STORAGE_KEY);
        else localStorage.setItem(STORAGE_KEY, oldState);
        state = previousState;
        render();
        throw error;
      }
      showToast("Quizzes imported. Your previous quiz is still in the library.");
    } catch (error) {
      for (const id of writtenVideoIds) {
        try {
          await videoDatabaseOperation("readwrite", store => store.delete(id));
        } catch (cleanupError) {
          console.error("Could not remove an incomplete imported video.", cleanupError);
        }
      }
      console.error("Could not import quizzes.", error);
      showToast(`Could not import quizzes: ${error.message}`);
    }
  }

  function saveCurrentQuiz() {
    if (questionTimerIndex !== undefined) {
      const timer = state.roundTimers[questionTimerIndex];
      timer.remaining = currentQuestionSeconds(timer);
      if (timer.remaining <= 0) stopQuestionTimer();
    }
    if (state.round5.running && finalTimerDeadline !== undefined) {
      if (Date.now() >= finalTimerDeadline) passFinalTurn(true);
      else state.round5.turns[state.round5.activeTeamId].remaining = (finalTimerDeadline - Date.now()) / 1000;
    }
    const name = state.quizName.trim();
    if (!name) {
      showToast("Give this quiz a name before saving it.");
      configurationTab = "quiz";
      renderConfiguration();
      $("#config-quiz-name").focus();
      return false;
    }

    const quizzes = readQuizLibrary();
    if (!quizzes) return false;
    const id = state.currentQuizId || crypto.randomUUID();
    const snapshot = { ...state, currentQuizId: id, round5: { ...state.round5, running: false }, roundTimers: state.roundTimers.map(timer => ({ ...timer, running: false })) };
    const record = { id, name, updatedAt: new Date().toISOString(), state: snapshot };
    const existingIndex = quizzes.findIndex(quiz => quiz.id === id);
    if (existingIndex >= 0) quizzes[existingIndex] = record;
    else quizzes.push(record);
    try {
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(quizzes));
      state.currentQuizId = id;
      return saveState();
    } catch (error) {
      console.error("Could not save this quiz to the local library.", error);
      showToast("This quiz could not be saved. It may be too large for this browser's available storage.");
      return false;
    }
  }

  function saveQuizToLibrary() {
    if (!saveCurrentQuiz()) return;
    renderConfiguration();
    showToast(`“${state.quizName}” saved.`);
  }

  function stateFromConfiguration(config, quizId) {
    const fresh = newState();
    fresh.quizName = typeof config.quizName === "string" && config.quizName.trim() ? config.quizName : "Christmas Eve Quiz";
    fresh.currentQuizId = quizId;
    fresh.roundPoints = restoreRoundPoints(config.roundPoints);

    const sourceTeams = Array.isArray(config.teams) ? config.teams.slice(0, 8) : [];
    fresh.teams = sourceTeams.map((team, index) => {
      const id = `team-${Date.now()}-${index}`;
      return { id, name: typeof team.name === "string" && team.name.trim() ? team.name : `Team ${index + 1}`, score: 0 };
    });
    while (fresh.teams.length < 2) {
      const index = fresh.teams.length + 1;
      fresh.teams.push({ id: `team-${Date.now()}-${index}`, name: `Team ${index}`, score: 0 });
    }
    fresh.selectedTeamId = fresh.teams[0].id;

    const configuredLimit = Number(config.round1 && config.round1.limit);
    fresh.round1.limit = PERFECT_SQUARES.includes(configuredLimit) ? configuredLimit : 16;
    const questions = config.round1 && Array.isArray(config.round1.questions) ? config.round1.questions : [];
    fresh.round1.questions = questions.slice(0, fresh.round1.limit).map(question => ({
      prompt: typeof question.prompt === "string" ? question.prompt : "",
      answer: typeof question.answer === "string" ? question.answer : ""
    }));
    while (fresh.round1.questions.length < fresh.round1.limit) fresh.round1.questions.push({ prompt: "", answer: "" });

    const sourceThemes = config.round2 && config.round2.themes ? config.round2.themes : {};
    fresh.round2.themes = Object.fromEntries(fresh.teams.map((team, index) => {
      const originalTeam = sourceTeams[index];
      const originalTheme = originalTeam && sourceThemes[originalTeam.id] ? sourceThemes[originalTeam.id] : emptyTheme();
      return [team.id, {
        theme: typeof originalTheme.theme === "string" ? originalTheme.theme : "",
        answers: normalizeArray(originalTheme.answers, 4).map(answer => typeof answer === "string" ? answer : ""),
        found: 0,
        passed: []
      }];
    }));
    fresh.round2.activeThemeId = fresh.teams[0].id;
    fresh.round2.guesserId = fresh.teams[0].id;
    fresh.round2.started = false;

    const originalTeams = fresh.teams.map((team, index) => ({ id: sourceTeams[index] && typeof sourceTeams[index].id === "string" ? sourceTeams[index].id : team.id }));
    const originalWordlinker = restoreWordlinker(config.round3, originalTeams);
    fresh.round3.activeTeamId = fresh.teams[0].id;
    fresh.round3.puzzles = Object.fromEntries(fresh.teams.map((team, index) => {
      const puzzle = originalWordlinker.puzzles[originalTeams[index].id];
      resetWordPuzzle(puzzle, team.id);
      return [team.id, puzzle];
    }));

    const originalPiclinker = restorePiclinker(config.round4, originalTeams);
    fresh.round4.activeTeamId = fresh.teams[0].id;
    fresh.round4.sets = Object.fromEntries(fresh.teams.map((team, index) => {
      const set = originalPiclinker.sets[originalTeams[index].id];
      resetPictureSet(set, team.id);
      return [team.id, set];
    }));

    const originalFinalThemes = restoreFinalThemes(config.round5, originalTeams);
    fresh.round5.themes = Object.fromEntries(fresh.teams.map((team, index) => [team.id, originalFinalThemes[originalTeams[index].id]]));
    const originalFinalAssociations = restoreFinalAssociations(config.round5, originalTeams);
    fresh.round5.associations = Object.fromEntries(fresh.teams.map((team, index) => [team.id, originalFinalAssociations[originalTeams[index].id]]));
    const originalFinalMedia = restoreFinalMedia(config.round5, originalTeams);
    fresh.round5.media = Object.fromEntries(fresh.teams.map((team, index) => [team.id, originalFinalMedia[originalTeams[index].id]]));
    fresh.round5.found = {};
    fresh.round5.reveal = false;
    fresh.round5.seconds = clampNumber(config.round5 && config.round5.seconds, 10, 300, 60);
    fresh.round5.activeTeamId = fresh.teams[0].id;
    fresh.round5.turns = Object.fromEntries(fresh.teams.map(team => [team.id, emptyFinalTurn(team.id, fresh.round5.seconds)]));
    fresh.round5.started = false;
    fresh.round5.running = false;
    fresh.round5.answers = {};
    fresh.roundTimers = restoreRoundTimers(config.roundTimers, fresh);
    return fresh;
  }

  function switchToState(nextState) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (error) {
      console.error("Could not switch quizzes.", error);
      showToast("Could not switch quizzes: the browser could not save the selected quiz.");
      return false;
    }
    if (countdown) clearInterval(countdown);
    countdown = undefined;
    finalTimerDeadline = undefined;
    stopQuestionTimer();
    closePhoneSession();
    state = nextState;
    saveIndicator.textContent = "Saved on this device";
    saveIndicator.classList.remove("unsaved");
    render();
    renderConfiguration();
    publishPhoneState();
    return true;
  }

  function loadQuizFromLibrary(quizId) {
    const quizzes = readQuizLibrary();
    if (!quizzes) return;
    const quiz = quizzes.find(item => item.id === quizId);
    if (!quiz) {
      showToast("That saved quiz could not be found.");
      renderConfiguration();
      return;
    }
    if (quizId === state.currentQuizId) return;
    if (!saveCurrentQuiz()) return;
    try {
      const nextState = quiz.state ? restoreState(quiz.state) : stateFromConfiguration(quiz.config, quiz.id);
      nextState.currentQuizId = quiz.id;
      if (switchToState(nextState)) showToast(`Switched to “${quiz.name}”.`);
    } catch (error) {
      console.error("Could not load the saved quiz.", error);
      showToast("This quiz could not be loaded. Your current quiz is unchanged.");
    }
  }

  function deleteQuizFromLibrary(quizId) {
    const quizzes = readQuizLibrary();
    if (!quizzes) return;
    const quiz = quizzes.find(item => item.id === quizId);
    if (!quiz) return;
    if (state.currentQuizId === quizId) {
      showToast("Switch to another quiz before deleting this one.");
      return;
    }
    if (!window.confirm(`Are you sure you want to delete this quiz?\n\n“${quiz.name}”\n\nThis cannot be undone.`)) return;
    try {
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(quizzes.filter(item => item.id !== quizId)));
      renderConfiguration();
      showToast(`“${quiz.name}” deleted.`);
    } catch (error) {
      console.error("Could not delete the saved quiz.", error);
      showToast("The saved quiz could not be deleted from this browser.");
    }
  }

  function startNewQuiz() {
    const name = $("#new-quiz-name").value.trim();
    if (!name) {
      showToast("Enter a name for your new quiz.");
      $("#new-quiz-name").focus();
      return;
    }
    if (!saveCurrentQuiz()) return;
    const fresh = newState();
    fresh.quizName = name;
    fresh.currentQuizId = crypto.randomUUID();
    const quizzes = readQuizLibrary();
    if (!quizzes) return;
    try {
      quizzes.push({ id: fresh.currentQuizId, name, updatedAt: new Date().toISOString(), state: fresh });
      localStorage.setItem(LIBRARY_KEY, JSON.stringify(quizzes));
    } catch (error) {
      console.error("Could not create the quiz.", error);
      showToast("Could not create the quiz. Free some browser storage and try again.");
      return;
    }
    if (!switchToState(fresh)) return;
    configurationTab = "quiz";
    renderConfiguration();
    showToast(`Created “${name}”.`);
  }

  function renderRoundOne() {
    const round = state.round1;
    const question = round.questions[round.current] || { prompt: "", answer: "" };
    const interval = Math.sqrt(round.limit);
    const checkpoints = Array.from({ length: round.limit / interval }, (_, index) => interval * (index + 1)).join(", ");
    const checkpoint = (round.current + 1) % interval === 0;
    const setup = `<div class="form-grid">
        <div class="field"><label for="question-count">Number of questions</label><select class="select" id="question-count" data-field="question-count">${PERFECT_SQUARES.map(count => `<option value="${count}" ${round.limit === count ? "selected" : ""}>${count} questions (${Math.sqrt(count)} checkpoints)</option>`).join("")}</select></div>
        <div class="field"><span class="field-label">Checkpoint pattern</span><div class="notice">Award ${pointLabel(state.roundPoints[0])} after questions ${checkpoints}. Set a limit that is a perfect square.</div></div>
      </div>
      <hr class="section-divider">
      <div class="form-grid">
        <div class="field"><label for="question-prompt">Question ${round.current + 1}</label><textarea class="textarea" id="question-prompt" data-field="question-prompt" data-index="${round.current}" placeholder="Add the question the quizmaster will read aloud">${escapeHtml(question.prompt)}</textarea></div>
        <div class="field"><label for="question-answer">Answer (quizmaster reference)</label><textarea class="textarea" id="question-answer" data-field="question-answer" data-index="${round.current}" placeholder="Keep the answer hidden from players">${escapeHtml(question.answer)}</textarea></div>
      </div>
      <div class="field-hint">Edit one question at a time here; moving through the round takes you to the next question.</div>`;
    return `${roundHero(0, [`${round.limit} questions`, `${pointLabel(state.roundPoints[0])} every ${interval}`, `Question ${round.current + 1} of ${round.limit}`])}
      ${renderQuestionTimer(0)}
      <article class="card">
        <div class="card-heading"><div><h3>Question ${round.current + 1}</h3><p>${checkpoint ? `Checkpoint question: award ${pointLabel(state.roundPoints[0])} for a correct answer.` : `Next scoring checkpoint at question ${Math.min(round.limit, (Math.floor(round.current / interval) + 1) * interval)}.`}</p></div><span class="card-badge">${checkpoint ? "CHECKPOINT" : "QUESTION"}</span></div>
        <div class="question-card"><div class="question-number">Question ${String(round.current + 1).padStart(2, "0")}</div><p class="question-text ${question.prompt ? "" : "question-placeholder"}">${question.prompt ? escapeHtml(question.prompt) : "Add a question in the quizmaster setup below."}</p></div>
        <div class="play-controls">
          <select class="select team-picker" aria-label="Team answering" data-field="selected-team">${teamOptions(state.selectedTeamId)}</select>
          ${checkpoint ? `<button class="button" type="button" data-action="checkpoint">Award checkpoint (+${state.roundPoints[0]})</button>` : `<span class="status-line">No points at this question number.</span>`}
          <button class="button button-secondary" type="button" data-action="reveal-question">${question.revealed ? "Hide answer" : "Reveal answer"}</button>
          <button class="button button-quiet" type="button" data-action="previous-question" ${round.current === 0 ? "disabled" : ""}>&larr; Previous</button>
          <button class="button button-quiet" type="button" data-action="next-question" ${round.current === round.limit - 1 || (!phoneQuizStarted && round.current === 0) ? "disabled" : ""}>Next question &rarr;</button>
        </div>
        ${question.revealed && question.answer ? `<div class="answer-reveal quizmaster-only"><strong>Answer:</strong> ${escapeHtml(question.answer)}</div>` : ""}
      </article>
      ${setupDetails("Question setup", setup)}`;
  }

  function renderRoundTwo() {
    const round = state.round2;
    const themeOwnerId = state.teams.some(team => team.id === round.activeThemeId) ? round.activeThemeId : state.teams[0].id;
    const theme = round.themes[themeOwnerId] || emptyTheme();
    const guesser = teamById(round.guesserId) || teamById(chooseLowestScoringTeam());
    const availableGuessers = state.teams.filter(team => !(theme.passed || []).includes(team.id));
    const answers = theme.answers || ["", "", "", ""];
    const teamFields = state.teams.map(team => {
      const card = round.themes[team.id] || emptyTheme();
      return `<div class="team-theme-row">
        <div class="field"><label for="theme-${escapeHtml(team.id)}">${escapeHtml(team.name)}'s theme</label><input class="input" id="theme-${escapeHtml(team.id)}" data-field="r2-theme" data-team="${escapeHtml(team.id)}" value="${escapeHtml(card.theme)}" placeholder="e.g. Things that are red"></div>
        <div class="field"><span class="field-label">Four accepted associations</span><div class="answer-fields">${[0, 1, 2, 3].map(index => `<input class="input" data-field="r2-answer" data-team="${escapeHtml(team.id)}" data-index="${index}" aria-label="Association ${index + 1} for ${escapeHtml(team.name)}" value="${escapeHtml((card.answers || [])[index] || "")}" placeholder="Association ${index + 1}">`).join("")}</div></div>
      </div>`;
    }).join("");
    const allTeamsPassed = theme.passed && theme.passed.length >= state.teams.length;
    const nextGuesser = availableGuessers.find(team => team.id !== guesser.id);
    return `${roundHero(1, ["4 associations per theme", `Currently: ${guesser.name}`])}
      ${renderQuestionTimer(1)}
      <article class="card">
        <div class="card-heading"><div><h3>Find four associations</h3><p>Choose the theme in play. The lowest-scoring team starts; pass to let another team try.</p></div><span class="card-badge">${theme.found || 0} / 4 FOUND</span></div>
        <div class="form-grid">
          <div class="field"><label for="active-theme">Theme in play</label><select class="select" id="active-theme" data-field="r2-active-theme">${state.teams.map(team => `<option value="${escapeHtml(team.id)}" ${team.id === themeOwnerId ? "selected" : ""}>${escapeHtml(team.name)}'s theme</option>`).join("")}</select></div>
          <div class="field"><label for="active-guesser">Team guessing</label><select class="select" id="active-guesser" data-field="r2-guesser">${teamOptions(round.guesserId)}</select></div>
        </div>
        <div class="question-card" style="margin-top:13px"><div class="question-number">THEME</div><p class="question-text ${theme.theme ? "" : "question-placeholder"}">${theme.theme ? escapeHtml(theme.theme) : "Add this team's theme in the quizmaster setup."}</p></div>
        <div class="play-controls">
          <button class="button" type="button" data-action="association-found" ${theme.found >= 4 || allTeamsPassed ? "disabled" : ""}>Correct association (+${state.roundPoints[1]})</button>
          <button class="button button-secondary" type="button" data-action="association-pass" ${theme.found >= 4 || !nextGuesser ? "disabled" : ""}>Give up / pass</button>
          <button class="button button-quiet" type="button" data-action="toggle-r2-answer">${round.reveal ? "Hide answers" : "Reveal answer key"}</button>
          <button class="button button-quiet" type="button" data-action="reset-theme-progress">Reset this theme</button>
        </div>
        <p class="status-line ${theme.found >= 4 ? "success-line" : ""}">${theme.found >= 4 ? "All four associations found." : `${Math.max(0, 4 - (theme.found || 0))} association${theme.found === 3 ? "" : "s"} remaining.`}${theme.passed && theme.passed.length ? ` Passed by ${theme.passed.map(id => teamById(id).name).join(", ")}.` : ""}</p>
        ${round.reveal ? `<div class="answer-panel quizmaster-only"><strong>Accepted answers:</strong> ${answers.filter(Boolean).map(escapeHtml).join(" · ") || "Add the answers in the setup below."}</div>` : ""}
      </article>
      ${setupDetails("Themes & answer keys", `<div class="team-theme-list">${teamFields}</div><p class="field-hint">Add one theme and four accepted answers for each team. These answer keys stay hidden until revealed.</p>`)}
      `;
  }

  function renderRoundThree() {
    const round = state.round3.puzzles[state.round3.activeTeamId];
    const solvedCount = round.groups.filter(group => group.solved).length;
    const allPassed = state.teams.every(team => round.passed.includes(team.id));
    const wordKey = word => word.trim().toLocaleLowerCase();
    const solvedWords = new Set(round.groups.filter(group => group.solved).flatMap(group => group.linkedWords).filter(Boolean).map(wordKey));
    return `${roundHero(2, ["3 rows × 4 words", "3 groups · 4 words each"])}
      ${renderQuestionTimer(2)}
      <article class="card">
        <div class="card-heading"><div><h3>Spot the connections</h3><p>Find each group of four linked words and guess its theme. Each correct group earns ${pointLabel(state.roundPoints[2])}; pass to let another team try.</p></div><span class="card-badge">${solvedCount} / 3 GROUPS SOLVED</span></div>
        <div class="data-grid">${round.words.map(word => `<div class="word-tile ${word && solvedWords.has(wordKey(word)) ? "word-tile-solved" : ""}">${word ? escapeHtml(word) : "&nbsp;"}</div>`).join("")}</div>
        <div class="play-controls">
          <label for="wordlinker-team">Grid in play</label><select class="select team-picker" id="wordlinker-team" data-field="r3-active-team">${teamOptions(state.round3.activeTeamId)}</select>
          <select class="select team-picker" aria-label="Team guessing" data-field="r3-guesser">${teamOptions(round.guesserId)}</select>
          ${round.groups.map((group, index) => `<button class="button" type="button" data-action="wordlinker-solved" data-index="${index}" ${group.solved || allPassed ? "disabled" : ""}>Group ${index + 1} ${group.solved ? "solved" : `correct (+${state.roundPoints[2]})`}</button>`).join("")}
          <button class="button button-secondary" type="button" data-action="wordlinker-pass" ${solvedCount === 3 || allPassed ? "disabled" : ""}>Give up / pass</button>
          <button class="button button-quiet" type="button" data-action="toggle-r3-answer">${round.reveal ? "Hide answer key" : "Reveal answer key"}</button>
          <button class="button button-quiet" type="button" data-action="reset-wordlinker">Reset puzzle</button>
        </div>
        <p class="status-line ${solvedCount === 3 ? "success-line" : ""}">${solvedCount === 3 ? "All three groups solved!" : allPassed ? "Every team has passed." : `${escapeHtml(teamById(round.guesserId).name)} is up next.`}${round.passed.length && !allPassed ? ` Passed: ${round.passed.map(id => escapeHtml(teamById(id).name)).join(", ")}.` : ""}</p>
        ${round.groups.filter(group => group.solved).map(group => `<div class="answer-panel"><strong>Solved theme:</strong> ${escapeHtml(group.theme || "Not set")} · ${group.linkedWords.filter(Boolean).map(escapeHtml).join(", ") || "No words set"}${group.solvedBy && state.teams.some(team => team.id === group.solvedBy) ? ` · ${escapeHtml(teamById(group.solvedBy).name)}` : ""}</div>`).join("")}
        ${round.reveal ? `<div class="answer-panel quizmaster-only">${round.groups.map((group, index) => `<strong>Group ${index + 1}:</strong> ${escapeHtml(group.theme || "Not set")} — ${group.linkedWords.filter(Boolean).map(escapeHtml).join(", ") || "No words set"}`).join("<br>")}</div>` : ""}
      </article>
      ${setupDetails("Puzzle setup", `<div class="field"><label for="word-grid">12 words (one per line)</label><textarea class="textarea" id="word-grid" data-field="r3-words" placeholder="Enter 12 words, one per line">${escapeHtml(round.words.join("\n"))}</textarea><span class="field-hint">They will be laid out in a 3 by 4 grid.</span></div>
        <hr class="section-divider">
        ${round.groups.map((group, index) => `<div class="form-grid">
          <div class="field"><label for="word-theme-${index}">Group ${index + 1} theme</label><input class="input" id="word-theme-${index}" data-field="r3-theme" data-group="${index}" value="${escapeHtml(group.theme)}" placeholder="Theme for these four words"></div>
          <div class="field"><label for="word-answers-${index}">Group ${index + 1} words</label><input class="input" id="word-answers-${index}" data-field="r3-linked" data-group="${index}" value="${escapeHtml(group.linkedWords.filter(Boolean).join(", "))}" placeholder="Four words, comma-separated"></div>
        </div>`).join("")}`)}
      `;
  }

  function renderRoundFour() {
    const round = state.round4.sets[state.round4.activeTeamId];
    const picture = round.pictures[round.current];
    const solved = Boolean(picture && round.solved.includes(round.current));
    const ready = round.pictures.length === PICTURES_PER_TEAM;
    return `${roundHero(3, [`${round.pictures.length} / ${PICTURES_PER_TEAM} pictures added`, "One set per team"])}
      ${renderQuestionTimer(3)}
      <article class="card">
        <div class="card-heading"><div><h3>${picture ? `Picture ${round.current + 1}` : "Picture clues"}</h3><p>The team starts its set; pass the remaining pictures to another team. Each correct answer earns ${pointLabel(state.roundPoints[3])}.</p></div><span class="card-badge">${round.pictures.length ? `${round.current + 1} / ${round.pictures.length}` : "NO PICTURES YET"}</span></div>
        ${ready ? "" : `<p class="status-line">Set up exactly ${PICTURES_PER_TEAM} pictures for this team before playing.</p>`}
        ${picture && picture.image ? `<img class="picture-preview" src="${escapeHtml(picture.image)}" alt="Quiz picture ${round.current + 1}">` : `<div class="picture-empty">${round.pictures.length ? "This picture has no image attached yet." : "Add your pictures in the quizmaster setup below."}</div>`}
        <div class="play-controls">
          <label for="picture-set-team">Set in play</label><select class="select team-picker" id="picture-set-team" data-field="r4-active-team">${teamOptions(state.round4.activeTeamId)}</select>
          <select class="select team-picker" aria-label="Team guessing" data-field="r4-guesser">${teamOptions(round.guesserId)}</select>
          <button class="button" type="button" data-action="picture-solved" ${!ready || !picture || solved ? "disabled" : ""}>Correct (+${state.roundPoints[3]}) &amp; next picture</button>
          <button class="button button-secondary" type="button" data-action="picture-pass" ${!ready || !picture || solved ? "disabled" : ""}>Pass remaining pictures</button>
          <button class="button button-quiet" type="button" data-action="toggle-picture-answer" ${!picture ? "disabled" : ""}>${round.revealed ? "Hide answer" : "Reveal answer"}</button>
          ${round.current > 0 ? `<button class="button button-quiet" type="button" data-action="previous-picture">&larr; Previous</button>` : ""}
          ${round.current < round.pictures.length - 1 ? `<button class="button button-quiet" type="button" data-action="next-picture">Next picture &rarr;</button>` : ""}
        </div>
        ${round.revealed && picture ? `<div class="answer-panel quizmaster-only"><strong>Answer:</strong> ${escapeHtml(picture.answer || "Add the answer in setup.")}</div>` : ""}
        ${solved ? `<p class="status-line success-line">This picture has been solved.</p>` : ""}
      </article>
      ${setupDetails("Picture setup", `<div class="field"><label for="picture-upload">Add picture files</label><input class="input" id="picture-upload" type="file" accept="image/*" multiple ${round.pictures.length >= PICTURES_PER_TEAM ? "disabled" : ""}><span class="field-hint">${round.pictures.length} / ${PICTURES_PER_TEAM} pictures. Images are resized and saved on this device.</span></div>
        ${round.pictures.length ? `<hr class="section-divider"><div class="team-theme-list">${round.pictures.map((item, index) => `<div class="team-theme-row">
          <div class="field"><label>Picture ${index + 1}</label>${item.image ? `<img src="${escapeHtml(item.image)}" alt="" style="width:100%;max-height:100px;object-fit:cover;border-radius:8px">` : `<span class="field-hint">No image</span>`}</div>
          <div class="field"><label for="picture-answer-${index}">Answer</label><div class="inline-field"><input class="input" id="picture-answer-${index}" data-field="r4-answer" data-index="${index}" value="${escapeHtml(item.answer)}" placeholder="Who or what is this?"><button class="button button-quiet button-small" type="button" data-action="remove-picture" data-index="${index}">Remove</button></div></div>
        </div>`).join("")}</div>` : `<p class="empty-state">No pictures added yet. Choose image files above to start building the round.</p>`}`)}
      `;
  }

  function renderRoundFive() {
    const round = state.round5;
    const team = teamById(round.activeTeamId) || teamById(chooseLowestScoringTeam());
    const turn = round.turns[team.id];
    const guesser = teamById(turn.guesserId);
    const theme = round.themes[team.id];
    const media = round.media[team.id];
    const themeReady = finalThemeReady(team.id);
    const answers = Array.isArray(round.answers[team.id]) ? round.answers[team.id] : [];
    const seconds = turn.remaining;
    const points = finalNextPoints(round, team.id);
    const finished = turn.finished || finalFoundCount(round, team.id) >= FINAL_ASSOCIATIONS;
    return `${roundHero(4, [`Starting at ${pointLabel(state.roundPoints[4])}, doubling each answer`, `${round.seconds}-second original turn`])}
      <article class="card">
        <div class="card-heading"><div><h3>Final associations</h3><p>Find five associations. Points double after each correct answer; remaining answers pass to the lowest-scoring eligible team.</p></div><span class="card-badge">${finished ? "THEME FINISHED" : round.running ? "TIMER RUNNING" : "READY"}</span></div>
        <div class="form-grid">
          <div class="field"><label for="final-team">Team's theme</label><select class="select" id="final-team" data-field="r5-team">${teamOptions(round.activeTeamId)}</select><span class="field-hint">Guessing: ${escapeHtml(guesser.name)}</span></div>
          <div class="field"><label for="final-association-theme">Theme</label><div class="question-card" id="final-association-theme"><p class="question-text ${media.type === "text" && !theme.trim() ? "question-placeholder" : ""}">${media.type === "text" ? (theme.trim() ? escapeHtml(theme) : "Add this team's theme in quizmaster setup.") : "Watch the video above."}</p></div></div>
        </div>
        <p class="status-line">${finished ? "This theme is finished." : points === null ? "The next value exceeds the supported score. Reduce the starting value in Scoring." : `Next correct answer: ${pointLabel(points)}.`}</p>
        <hr class="section-divider">
        ${round.timeoutNotice ? `<p class="timer-notice" role="status">${escapeHtml(round.timeoutNotice)}</p>` : ""}
        <div class="timer-display ${seconds <= 10 ? "urgent" : ""}" id="timer-display">${formatTime(seconds)}</div>
        <div class="play-controls">
          <button class="button" type="button" data-action="timer-toggle" ${seconds <= 0 || finished || (!round.running && !phoneQuizStarted) ? "disabled" : ""}>${round.running ? "Pause timer" : "Start timer"}</button>
          <button class="button button-secondary" type="button" data-action="timer-reset" ${finished ? "disabled" : ""}>Reset this turn</button>
          <button class="button button-secondary" type="button" data-action="final-pass" ${finished ? "disabled" : ""}>Give up / pass remaining</button>
          <button class="button button-quiet" type="button" data-action="final-next-team">Next team's theme &rarr;</button>
        </div>
        <hr class="section-divider">
        <div class="quizmaster-only">
          <button class="button button-quiet" type="button" data-action="toggle-final-answers">${round.reveal ? "Hide answer key" : "Show answer key"}</button>
          ${round.reveal ? `<div class="play-controls">${round.associations[team.id].map((word, index) => {
            const guessed = finalAssociationGuessed(round, team.id, word, index);
            return `<button class="button button-secondary" type="button" data-action="final-association-found" data-index="${index}" ${!word.trim() || !themeReady || !round.running || seconds <= 0 || guessed || finished || points === null ? "disabled" : ""}>${escapeHtml(word.trim() || `Association ${index + 1} (not set)`)}${guessed ? " · guessed" : points === null ? " · value too large" : ` · correct (+${points})`}</button>`;
          }).join("")}</div>` : ""}
        </div>
        ${answers.length ? `<ul class="association-list">${answers.map(answer => `<li class="association-chip">${escapeHtml(answer)}</li>`).join("")}</ul>` : `<p class="status-line">No associations counted for ${escapeHtml(team.name)} yet.</p>`}
      </article>
      ${setupDetails("Final round setup", `<div class="form-grid">
        ${media.type === "text" ? `<div class="field"><label for="final-theme">${escapeHtml(team.name)}'s theme</label><input class="input" id="final-theme" data-field="r5-theme" value="${escapeHtml(theme)}" placeholder="e.g. Things you find at Christmas"></div>` : `<div class="field"><span class="field-label">${escapeHtml(team.name)}'s theme</span><span class="field-hint">Video selected. Change it in Quizmaster setup.</span></div>`}
        <div class="field"><label for="final-seconds">Original team time in seconds (10–300)</label><input class="input" id="final-seconds" data-field="r5-seconds" type="number" min="10" max="300" step="5" value="${round.seconds}"></div>
      </div><div class="config-association-fields">${round.associations[team.id].map((word, index) => `<div class="field"><label for="final-answer-${index}">Association ${index + 1}</label><input class="input" id="final-answer-${index}" data-field="r5-association" data-index="${index}" value="${escapeHtml(word)}" placeholder="Association ${index + 1}"></div>`).join("")}</div>`)}
      `;
  }

  function finalAssociationGuessed(round, teamId, word, index) {
    return (round.found[teamId] || []).includes(index) ||
      Boolean(word.trim() && (round.answers[teamId] || []).some(answer => answer.trim().toLocaleLowerCase() === word.trim().toLocaleLowerCase()));
  }

  function finalFoundCount(round, teamId) {
    return Math.min(FINAL_ASSOCIATIONS, Math.max((round.found[teamId] || []).length, (round.answers[teamId] || []).length));
  }

  function finalNextPoints(round, teamId) {
    const points = state.roundPoints[4] * (2 ** finalFoundCount(round, teamId));
    return Number.isSafeInteger(points) ? points : null;
  }

  function syncFinalAssociationButtons() {
    const round = state.round5;
    const teamId = round.activeTeamId;
    const turn = round.turns[teamId];
    const points = finalNextPoints(round, teamId);
    $$('[data-action="final-association-found"]').forEach(button => {
      const index = Number(button.dataset.index);
      const word = round.associations[teamId][index];
      const guessed = finalAssociationGuessed(round, teamId, word, index);
      button.textContent = `${word.trim() || `Association ${index + 1} (not set)`}${guessed ? " · guessed" : points === null ? " · value too large" : ` · correct (+${points})`}`;
      button.disabled = !word.trim() || !finalThemeReady(teamId) || !round.running || turn.remaining <= 0 || guessed || turn.finished || finalFoundCount(round, teamId) >= FINAL_ASSOCIATIONS || points === null;
    });
  }

  function formatTime(seconds) {
    const safeSeconds = Math.ceil(Math.max(0, Number(seconds) || 0));
    return `${String(Math.floor(safeSeconds / 60)).padStart(2, "0")}:${String(safeSeconds % 60).padStart(2, "0")}`;
  }

  function currentQuestionSeconds(timer) {
    return timer.running && questionTimerDeadline !== undefined
      ? Math.max(0, (questionTimerDeadline - Date.now()) / 1000)
      : timer.remaining;
  }

  function stopQuestionTimer() {
    if (questionTimerIndex === undefined) return;
    const timer = state.roundTimers[questionTimerIndex];
    timer.remaining = currentQuestionSeconds(timer);
    timer.running = false;
    if (timer.remaining <= 0) timer.expired = true;
    clearInterval(questionCountdown);
    questionCountdown = undefined;
    questionTimerDeadline = undefined;
    questionTimerIndex = undefined;
  }

  function syncQuestionTimers() {
    state.roundTimers.forEach((timer, index) => {
      const key = roundClueKey(state, index);
      if (timer.key === key) return;
      if (questionTimerIndex === index) stopQuestionTimer();
      state.roundTimers[index] = emptyRoundTimer(key, timer.seconds);
    });
  }

  function resetQuestionTimer(index) {
    if (questionTimerIndex === index) stopQuestionTimer();
    const timer = state.roundTimers[index];
    state.roundTimers[index] = emptyRoundTimer(roundClueKey(state, index), timer.seconds);
  }

  function renderQuestionTimer(index) {
    const timer = state.roundTimers[index];
    const remaining = currentQuestionSeconds(timer);
    const reason = timer.running ? "" : timerGateMessage(index);
    return `<section class="card question-timer" aria-label="Round timer">
      <div><p class="section-kicker">TIMER</p><div id="question-timer-display" class="timer-display ${remaining <= 10 ? "urgent" : ""}">${formatTime(remaining)}</div></div>
      <div class="play-controls quizmaster-only"><button class="button" id="question-timer-toggle" type="button" data-action="question-timer-toggle" ${timer.expired || reason ? "disabled" : ""}>${timer.running ? "Pause timer" : "Start timer"}</button><button class="button button-secondary" type="button" data-action="question-timer-reset">Reset timer</button></div>
      <p class="status-line" id="question-timer-gate" ${reason ? "" : "hidden"}>${escapeHtml(reason)}</p>
      ${timer.expired ? '<p class="timer-notice" role="status">Time is up. Waiting for the quizmaster.</p>' : ""}
    </section>`;
  }

  async function startFirstQuestion() {
    const reason = timerGateMessage(state.currentRound);
    if (reason) {
      showToast(reason);
      return;
    }
    const startingSession = phoneSessionId;
    const teamIds = state.teams.map(team => team.id);
    phoneStartPending = true;
    phoneStartController = new AbortController();
    const timeout = setTimeout(() => phoneStartController.abort(), 8000);
    updateTimerGate();
    let started = false;
    try {
      const response = await fetch("/api/start", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Quizmaster-Token": phoneHostToken },
        signal: phoneStartController.signal,
        body: JSON.stringify({ sessionId: startingSession, teamIds })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Server returned ${response.status}.`);
      if (phoneSessionStarted && phoneSessionId === startingSession) {
        if (state.currentRound !== 0 || state.round1.current !== 0 ||
            teamIds.length !== state.teams.length || !teamIds.every((id, index) => state.teams[index].id === id)) {
          closePhoneSession();
          publishPhoneState();
          throw new Error("The quiz changed while starting. Open the lobby and have teams ready up again.");
        }
        phoneQuizStarted = true;
        sessionStorage.setItem(phoneQuizStartedKey, phoneSessionId);
        started = true;
      }
    } catch (error) {
      console.error("Could not start the quiz.", error);
      showToast(error.name === "AbortError" ? "Starting the quiz was cancelled or timed out." : error.message || "Could not start the quiz.");
    } finally {
      clearTimeout(timeout);
      phoneStartController = undefined;
      phoneStartPending = false;
      renderPhoneSession();
      updateTimerGate();
    }
    if (started) startQuestionTimer();
  }

  function startQuestionTimer() {
    const index = state.currentRound;
    if (index >= 4) return;
    const timer = state.roundTimers[index];
    if (timer.running || timer.expired || timer.remaining <= 0) return;
    if (phoneStartPending) return;
    if (!phoneQuizStarted) {
      startFirstQuestion();
      return;
    }
    timer.running = true;
    questionTimerIndex = index;
    questionTimerDeadline = Date.now() + timer.remaining * 1000;
    saveState();
    renderRound();
    let displayedSeconds = Math.ceil(timer.remaining);
    questionCountdown = setInterval(() => {
      timer.remaining = currentQuestionSeconds(timer);
      if (timer.remaining <= 0) {
        stopQuestionTimer();
        timer.expired = true;
        saveState();
        renderRound();
        showToast("Time is up. Choose when to continue.");
        return;
      }
      const display = $("#question-timer-display");
      if (display) {
        display.textContent = formatTime(timer.remaining);
        display.classList.toggle("urgent", timer.remaining <= 10);
      }
      const seconds = Math.ceil(timer.remaining);
      if (seconds !== displayedSeconds) {
        displayedSeconds = seconds;
        saveState(false);
      }
    }, 200);
  }

  function syncRoundTwoGuesser() {
    const theme = state.round2.themes[state.round2.activeThemeId];
    if (theme && theme.passed.includes(state.round2.guesserId)) {
      const next = state.teams.find(team => !theme.passed.includes(team.id));
      if (next) state.round2.guesserId = next.id;
    }
  }

  function rotateGuesser(currentId, excludedIds = []) {
    const currentIndex = state.teams.findIndex(team => team.id === currentId);
    for (let offset = 1; offset <= state.teams.length; offset += 1) {
      const candidate = state.teams[(currentIndex + offset + state.teams.length) % state.teams.length];
      if (!excludedIds.includes(candidate.id)) return candidate.id;
    }
    return currentId;
  }

  function resetRoundProgress() {
    stopQuestionTimer();
    if (countdown) clearInterval(countdown);
    countdown = undefined;
    finalTimerDeadline = undefined;
    state.teams.forEach(team => { team.score = 0; });
    state.currentRound = 0;
    state.selectedTeamId = state.teams[0].id;
    state.round1.current = 0;
    state.round1.questions.forEach(question => { delete question.revealed; });
    Object.values(state.round2.themes).forEach(theme => {
      theme.found = 0;
      theme.passed = [];
    });
    state.round2.activeThemeId = state.teams[0].id;
    state.round2.guesserId = chooseLowestScoringTeam();
    state.round2.reveal = false;
    state.round2.started = false;
    state.round3.activeTeamId = state.teams[0].id;
    state.teams.forEach(team => resetWordPuzzle(state.round3.puzzles[team.id], team.id));
    state.round4.activeTeamId = state.teams[0].id;
    state.teams.forEach(team => resetPictureSet(state.round4.sets[team.id], team.id));
    state.round5.running = false;
    state.round5.activeTeamId = chooseLowestScoringTeam();
    state.round5.turns = Object.fromEntries(state.teams.map(team => [team.id, emptyFinalTurn(team.id, state.round5.seconds)]));
    state.round5.started = false;
    state.round5.answers = {};
    state.round5.found = {};
    state.round5.reveal = false;
    state.round5.timeoutNotice = "";
    state.roundTimers = state.roundTimers.map((timer, index) => emptyRoundTimer(roundClueKey(state, index), timer.seconds));
    closePhoneSession();
    saveState();
    render();
    renderPhoneSession();
    showToast("Scores and round progress have been reset. Your team names are unchanged.");
  }

  function startTimer() {
    if (!phoneQuizStarted) {
      showToast("Start the quiz with the first question after every team is ready.");
      return;
    }
    const round = state.round5;
    const turn = round.turns[round.activeTeamId];
    if (round.running || turn.remaining <= 0 || turn.finished || finalFoundCount(round, round.activeTeamId) >= FINAL_ASSOCIATIONS) return;
    round.timeoutNotice = "";
    round.running = true;
    finalTimerDeadline = Date.now() + turn.remaining * 1000;
    saveState();
    renderRound();
    let displayedSeconds = Math.ceil(turn.remaining);
    countdown = setInterval(() => {
      turn.remaining = Math.max(0, (finalTimerDeadline - Date.now()) / 1000);
      if (turn.remaining === 0) {
        passFinalTurn(true);
        return;
      }
      const timer = $("#timer-display");
      if (timer) {
        timer.textContent = formatTime(turn.remaining);
        timer.classList.toggle("urgent", turn.remaining <= 10);
      }
      const currentSeconds = Math.ceil(turn.remaining);
      if (currentSeconds !== displayedSeconds) {
        displayedSeconds = currentSeconds;
        saveState();
      }
    }, 200);
  }

  function stopFinalTimer() {
    const round = state.round5;
    const turn = round.turns[round.activeTeamId];
    if (round.running && finalTimerDeadline !== undefined) turn.remaining = Math.max(0, (finalTimerDeadline - Date.now()) / 1000);
    round.running = false;
    if (countdown) clearInterval(countdown);
    countdown = undefined;
    finalTimerDeadline = undefined;
  }

  function pauseTimer() {
    if (finalTimerDeadline !== undefined && Date.now() >= finalTimerDeadline) {
      passFinalTurn(true);
      return;
    }
    stopFinalTimer();
    saveState();
    renderRound();
  }

  function passFinalTurn(timedOut = false) {
    const round = state.round5;
    const turn = round.turns[round.activeTeamId];
    if (turn.finished || finalFoundCount(round, round.activeTeamId) >= FINAL_ASSOCIATIONS) return;
    const previous = teamById(turn.guesserId).name;
    stopFinalTimer();
    round.timeoutNotice = timedOut ? `${previous}'s time is up.` : "";
    if (!turn.passed.includes(turn.guesserId)) turn.passed.push(turn.guesserId);
    const next = lowestEligibleTeam(turn.passed);
    if (next) {
      turn.guesserId = next.id;
      turn.remaining = round.seconds / 3;
    } else {
      turn.finished = true;
      turn.remaining = 0;
    }
    saveState();
    render();
    showToast(next ? `${timedOut ? `${previous}'s time is up. ` : ""}${next.name} can try the remaining answers.` : "Every team has passed on this theme.");
  }

  function setFinalSeconds(seconds) {
    const round = state.round5;
    const oldSeconds = round.seconds;
    round.seconds = clampNumber(seconds, 10, 300, 60);
    Object.entries(round.turns).forEach(([ownerId, turn]) => {
      if (turn.finished) return;
      const oldDuration = turn.guesserId === ownerId ? oldSeconds : oldSeconds / 3;
      if (ownerId === round.activeTeamId ? !round.running : turn.remaining === oldDuration) {
        turn.remaining = turn.guesserId === ownerId ? round.seconds : round.seconds / 3;
      }
    });
    const display = $("#timer-display");
    if (display && !round.running) {
      display.textContent = formatTime(round.turns[round.activeTeamId].remaining);
      display.classList.toggle("urgent", round.turns[round.activeTeamId].remaining <= 10);
      syncFinalAssociationButtons();
    }
  }

  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error(`${file.name} is not a readable image.`));
        image.onload = () => {
          const maxDimension = 1100;
          const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext("2d");
          if (!context) {
            reject(new Error("Your browser could not prepare the image."));
            return;
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", .82));
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  async function addFinalVideo(file, ownerId) {
    const targetState = state;
    const media = targetState.round5.media[ownerId];
    if (!media || media.type !== "file") return;
    if (!file.type.startsWith("video/")) {
      showToast("Choose a video file supported by your browser.");
      return;
    }
    const upload = {};
    videoUploads.set(media, upload);
    try {
      const id = crypto.randomUUID();
      await videoDatabaseOperation("readwrite", store => store.put(file, id));
      if (state !== targetState || state.round5.media[ownerId] !== media || media.type !== "file" || videoUploads.get(media) !== upload) {
        await videoDatabaseOperation("readwrite", store => store.delete(id));
        showToast("The quiz or video selection changed while the file was being saved. Select it again if needed.");
        return;
      }
      const previousId = media.fileId;
      const previousName = media.fileName;
      media.fileId = id;
      media.fileName = file.name;
      if (!saveState()) {
        media.fileId = previousId;
        media.fileName = previousName;
        await videoDatabaseOperation("readwrite", store => store.delete(id));
        return;
      }
      videoUploads.delete(media);
      renderRound();
      if (configurationDialog.open) renderConfiguration();
      showToast(`Video saved for ${teamById(ownerId).name}.`);
    } catch (error) {
      console.error("Could not save the final associations video.", error);
      showToast("Could not save the video. Check browser storage and try again.");
    }
  }

  function handleInput(event) {
    const field = event.target.dataset.field;
    if (!field) return;
    const value = event.target.value;
    const teamId = event.target.dataset.team;
    const index = Number(event.target.dataset.index);
    const groupIndex = Number(event.target.dataset.group);

    if (field === "config-round-points" || field === "config-timer-seconds") {
      return;
    } else if (field === "team-name" || field === "config-team-name") {
      const team = teamById(teamId);
      if (team) {
        team.name = value.trim() || `Team ${state.teams.indexOf(team) + 1}`;
        const cardName = $(`[data-team-card="${CSS.escape(teamId)}"] .team-name-display`);
        if (cardName) cardName.textContent = team.name;
        $$("select option").filter(option => option.value === teamId).forEach(option => { option.textContent = team.name; });
      }
    } else if (field === "config-quiz-name") {
      state.quizName = value;
    } else if (field === "question-prompt" || field === "question-answer") {
      while (state.round1.questions.length <= index) state.round1.questions.push({ prompt: "", answer: "" });
      state.round1.questions[index][field === "question-prompt" ? "prompt" : "answer"] = value;
    } else if (field === "config-question-prompt" || field === "config-question-answer") {
      while (state.round1.questions.length <= index) state.round1.questions.push({ prompt: "", answer: "" });
      state.round1.questions[index][field === "config-question-prompt" ? "prompt" : "answer"] = value;
      if (field === "config-question-prompt") {
        const summary = event.target.closest("details").querySelector("summary");
        summary.textContent = `Question ${index + 1} · ${value.trim().slice(0, 62) || "Not written yet"}`;
      }
    } else if (field === "r2-theme") {
      if (!state.round2.themes[teamId]) state.round2.themes[teamId] = emptyTheme();
      state.round2.themes[teamId].theme = value;
    } else if (field === "r2-answer") {
      if (!state.round2.themes[teamId]) state.round2.themes[teamId] = emptyTheme();
      state.round2.themes[teamId].answers[index] = value;
    } else if (field === "config-r3-word") {
      state.round3.puzzles[configurationWordTeamId].words[index] = value;
    } else if (field === "config-r3-theme" || field === "r3-theme") {
      const ownerId = field === "config-r3-theme" ? configurationWordTeamId : state.round3.activeTeamId;
      const group = state.round3.puzzles[ownerId].groups[groupIndex];
      if (group) group.theme = value;
    } else if (field === "config-r3-linked") {
      const group = state.round3.puzzles[configurationWordTeamId].groups[groupIndex];
      if (group) group.linkedWords[index] = value;
    } else if (field === "r3-linked") {
      const group = state.round3.puzzles[state.round3.activeTeamId].groups[groupIndex];
      if (group) {
        group.linkedWords = normalizeArray(value.split(",").map(word => word.trim()).filter(Boolean), 4);
      }
    } else if (field === "r4-answer" || field === "config-r4-answer") {
      const ownerId = field === "config-r4-answer" ? configurationPictureTeamId : state.round4.activeTeamId;
      const picture = state.round4.sets[ownerId].pictures[index];
      if (picture) picture.answer = value;
    } else if (field === "r5-theme" || field === "config-r5-theme") {
      const ownerId = field === "r5-theme" ? state.round5.activeTeamId : teamId;
      state.round5.themes[ownerId] = value;
      if (ownerId === state.round5.activeTeamId && state.round5.media[ownerId].type === "text") {
        const themeBox = $("#final-association-theme");
        if (themeBox) themeBox.innerHTML = `<p class="question-text ${value.trim() ? "" : "question-placeholder"}">${value.trim() ? escapeHtml(value) : "Add this team's theme in quizmaster setup."}</p>`;
        syncFinalAssociationButtons();
      }
    } else if (field === "config-r5-youtube") {
      state.round5.media[teamId].youtubeUrl = value;
      event.target.setCustomValidity(!value.trim() || youtubeVideoId(value) ? "" : "Enter a valid YouTube video link.");
      if (teamId === state.round5.activeTeamId) syncFinalAssociationButtons();
    } else if (field === "r5-association" || field === "config-r5-association") {
      const ownerId = field === "r5-association" ? state.round5.activeTeamId : teamId;
      if (state.round5.associations[ownerId] && index >= 0 && index < FINAL_ASSOCIATIONS) {
        state.round5.associations[ownerId][index] = value;
        if (ownerId === state.round5.activeTeamId) syncFinalAssociationButtons();
      }
    } else if (field === "r5-seconds" || field === "config-r5-seconds") {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) setFinalSeconds(parsed);
    }
    saveState();
  }

  function handleChange(event) {
    const field = event.target.dataset.field;
    const value = event.target.value;
    if (field === "config-timer-seconds") {
      const index = Number(event.target.dataset.index);
      if (!Number.isInteger(index) || index < 0 || index >= 4) return;
      const seconds = event.target.valueAsNumber;
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > 3600) {
        event.target.value = state.roundTimers[index].seconds;
        showToast("Enter a whole number of seconds from 1 to 3600.");
        return;
      }
      resetQuestionTimer(index);
      state.roundTimers[index].seconds = seconds;
      state.roundTimers[index].remaining = seconds;
      saveState();
      renderRound();
      return;
    } else if (field === "config-round-points") {
      const index = Number(event.target.dataset.index);
      if (!Number.isInteger(index) || index < 0 || index >= ROUNDS.length) return;
      const points = event.target.valueAsNumber;
      if (!Number.isSafeInteger(points) || points < 0) {
        event.target.value = state.roundPoints[index];
        showToast("Enter a non-negative whole number of points.");
        return;
      }
      state.roundPoints[index] = points;
      saveState();
      renderRound();
      return;
    } else if (field === "selected-team") {
      state.selectedTeamId = value;
    } else if (field === "question-count" || field === "config-question-limit") {
      const count = Number(value);
      if (!PERFECT_SQUARES.includes(count)) {
        showToast("Choose a perfect-square question count.");
        return;
      }
      const oldQuestions = state.round1.questions;
      state.round1.limit = count;
      state.round1.questions = Array.from({ length: count }, (_, index) => oldQuestions[index] || { prompt: "", answer: "" });
      state.round1.current = Math.min(state.round1.current, count - 1);
      saveState();
      render();
      if (configurationDialog.open) renderConfiguration();
      return;
    } else if (field === "r2-active-theme") {
      state.round2.activeThemeId = value;
      state.round2.reveal = false;
      syncRoundTwoGuesser();
      saveState();
      renderRound();
      return;
    } else if (field === "r2-guesser") {
      const currentTheme = state.round2.themes[state.round2.activeThemeId];
      if (currentTheme && currentTheme.passed.includes(value)) {
        const next = state.teams.find(team => !currentTheme.passed.includes(team.id));
        if (next) {
          state.round2.guesserId = next.id;
          showToast("That team has already passed on this theme.");
          saveState();
          renderRound();
          return;
        }
      }
      state.round2.guesserId = value;
    } else if (field === "config-r3-team") {
      if (!state.teams.some(team => team.id === value)) return;
      configurationWordTeamId = value;
      renderConfiguration();
      return;
    } else if (field === "r3-active-team") {
      if (!state.teams.some(team => team.id === value)) return;
      state.round3.activeTeamId = value;
      saveState();
      renderRound();
      return;
    } else if (field === "r3-guesser") {
      const puzzle = state.round3.puzzles[state.round3.activeTeamId];
      if (puzzle.passed.includes(value)) {
        const next = state.teams.find(team => !puzzle.passed.includes(team.id));
        if (next) {
          puzzle.guesserId = next.id;
          showToast("That team has already passed on this puzzle.");
          saveState();
          renderRound();
          return;
        }
      }
      puzzle.guesserId = value;
    } else if (field === "r3-words") {
      const puzzle = state.round3.puzzles[state.round3.activeTeamId];
      puzzle.words = value.split(/\r?\n/).slice(0, 12);
      while (puzzle.words.length < 12) puzzle.words.push("");
      saveState();
      renderRound();
      return;
    } else if (field === "config-r4-team") {
      if (!state.teams.some(team => team.id === value)) return;
      configurationPictureTeamId = value;
      renderConfiguration();
      return;
    } else if (field === "r4-active-team") {
      if (!state.teams.some(team => team.id === value)) return;
      state.round4.activeTeamId = value;
      saveState();
      renderRound();
      return;
    } else if (field === "r4-guesser") {
      state.round4.sets[state.round4.activeTeamId].guesserId = value;
    } else if (field === "config-r5-media") {
      if (!state.round5.media[event.target.dataset.team] || !["text", "youtube", "file"].includes(value)) return;
      const ownerId = event.target.dataset.team;
      videoUploads.delete(state.round5.media[ownerId]);
      state.round5.media[ownerId].type = value;
      saveState();
      renderRound();
      renderConfiguration();
      return;
    } else if (field === "config-r5-youtube") {
      if (value.trim() && !youtubeVideoId(value)) showToast("Enter a valid YouTube video link.");
      renderRound();
      return;
    } else if (field === "r5-team") {
      if (!state.teams.some(team => team.id === value)) return;
      if (state.round5.running && Date.now() >= finalTimerDeadline) passFinalTurn(true);
      else stopFinalTimer();
      state.round5.activeTeamId = value;
      state.round5.reveal = false;
      state.round5.timeoutNotice = "";
      saveState();
      renderRound();
      return;
    }
    saveState();
  }

  function handleAction(action, target) {
    const teamId = target.dataset.team;
    const index = Number(target.dataset.index);
    switch (action) {
      case "start-phone-session":
        if (!phoneConnected || !phoneHostToken) return;
        stopQuestionTimer();
        stopFinalTimer();
        phoneSessionId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join("");
        phoneSessionStarted = true;
        phoneQuizStarted = false;
        phoneLobbyState = null;
        appliedNameRevisions.clear();
        sessionStorage.setItem(liveSessionKey, phoneHostToken);
        sessionStorage.setItem(phoneSessionIdKey, phoneSessionId);
        sessionStorage.removeItem(phoneQuizStartedKey);
        saveState();
        renderPhoneSession();
        renderRound();
        break;
      case "end-phone-session":
        stopQuestionTimer();
        stopFinalTimer();
        closePhoneSession();
        saveState();
        renderPhoneSession();
        renderRound();
        break;
      case "open-configuration":
        renderConfiguration();
        configurationDialog.showModal();
        break;
      case "close-configuration":
        configurationDialog.close();
        render();
        break;
      case "config-tab":
        configurationTab = target.dataset.tab;
        renderConfiguration();
        break;
      case "save-quiz":
        saveQuizToLibrary();
        break;
      case "export-quizzes":
        exportQuizzes();
        break;
      case "load-quiz":
        loadQuizFromLibrary(target.dataset.quiz);
        break;
      case "delete-quiz":
        deleteQuizFromLibrary(target.dataset.quiz);
        break;
      case "new-quiz":
        startNewQuiz();
        break;
      case "go-round":
        if (Number(target.dataset.round) !== state.currentRound) stopQuestionTimer();
        if (state.round5.running && Number(target.dataset.round) !== 4) {
          if (Date.now() >= finalTimerDeadline) passFinalTurn(true);
          else stopFinalTimer();
        }
        state.currentRound = Number(target.dataset.round);
        if (state.currentRound === 1 && !state.round2.started) {
          state.round2.activeThemeId = chooseLowestScoringTeam();
          state.round2.guesserId = chooseLowestScoringTeam();
          state.round2.started = true;
        }
        if (state.currentRound === 4 && !state.round5.started) {
          state.round5.activeTeamId = chooseLowestScoringTeam();
          state.round5.started = true;
        }
        saveState();
        render();
        break;
      case "add-team": {
        if (state.teams.length >= 8) {
          showToast("A quiz can have at most 8 teams.");
          return;
        }
        const id = `team-${Date.now()}`;
        const team = { id, name: `Team ${state.teams.length + 1}`, score: 0 };
        state.teams.push(team);
        state.round2.themes[id] = emptyTheme();
        state.round2.guesserId = chooseLowestScoringTeam();
        state.round3.puzzles[id] = emptyWordPuzzle(id);
        state.round4.sets[id] = emptyPictureSet(id);
        state.round5.themes[id] = "";
        state.round5.media[id] = emptyFinalMedia();
        state.round5.associations[id] = Array(FINAL_ASSOCIATIONS).fill("");
        state.round5.turns[id] = emptyFinalTurn(id, state.round5.seconds);
        saveState();
        render();
        if (configurationDialog.open) renderConfiguration();
        break;
      }
      case "remove-team":
        if (state.teams.length <= 2) return;
        if (state.round5.running && (state.round5.activeTeamId === teamId || state.round5.turns[state.round5.activeTeamId].guesserId === teamId)) stopFinalTimer();
        state.teams = state.teams.filter(team => team.id !== teamId);
        delete state.round2.themes[teamId];
        if (!state.teams.some(team => team.id === state.round2.activeThemeId)) state.round2.activeThemeId = state.teams[0].id;
        Object.values(state.round2.themes).forEach(theme => {
          theme.passed = theme.passed.filter(id => id !== teamId);
        });
        state.round2.guesserId = state.teams.some(team => team.id === state.round2.guesserId) ? state.round2.guesserId : state.teams[0].id;
        delete state.round3.puzzles[teamId];
        if (state.round3.activeTeamId === teamId) state.round3.activeTeamId = state.teams[0].id;
        Object.values(state.round3.puzzles).forEach(puzzle => {
          puzzle.passed = puzzle.passed.filter(id => id !== teamId);
          puzzle.groups.forEach(group => { if (group.solvedBy === teamId) group.solvedBy = null; });
          if (!state.teams.some(team => team.id === puzzle.guesserId)) {
            const next = state.teams.find(team => !puzzle.passed.includes(team.id));
            puzzle.guesserId = (next || state.teams[0]).id;
          }
        });
        delete state.round4.sets[teamId];
        if (state.round4.activeTeamId === teamId) state.round4.activeTeamId = state.teams[0].id;
        Object.entries(state.round4.sets).forEach(([ownerId, set]) => {
          if (!state.teams.some(team => team.id === set.guesserId)) set.guesserId = ownerId;
        });
        if (!state.teams.some(team => team.id === state.round5.activeTeamId)) {
          state.round5.activeTeamId = state.teams[0].id;
          state.round5.reveal = false;
        }
        if (!state.teams.some(team => team.id === state.selectedTeamId)) state.selectedTeamId = state.teams[0].id;
        delete state.round5.themes[teamId];
        delete state.round5.media[teamId];
        delete state.round5.associations[teamId];
        delete state.round5.found[teamId];
        delete state.round5.answers[teamId];
        delete state.round5.turns[teamId];
        Object.entries(state.round5.turns).forEach(([ownerId, turn]) => {
          turn.passed = turn.passed.filter(id => id !== teamId);
          if (turn.guesserId === teamId) {
            const next = lowestEligibleTeam(turn.passed);
            turn.guesserId = next ? next.id : ownerId;
            turn.remaining = next ? state.round5.seconds / 3 : 0;
            if (!next) turn.finished = true;
          }
        });
        saveState();
        render();
        if (configurationDialog.open) renderConfiguration();
        break;
      case "add-question": {
        const round = state.round1;
        if (round.questions.length >= round.limit) {
          const nextLimit = PERFECT_SQUARES.find(count => count > round.limit);
          if (!nextLimit) {
            showToast("The question limit is already at the maximum of 100.");
            return;
          }
          round.limit = nextLimit;
        }
        round.questions.push({ prompt: "", answer: "" });
        saveState();
        render();
        renderConfiguration();
        break;
      }
      case "remove-question":
        if (state.round1.questions.length <= 1) {
          showToast("Keep at least one question in the list.");
          return;
        }
        const changesCurrentQuestion = index <= state.round1.current;
        state.round1.questions.splice(index, 1);
        state.round1.current = clampIndex(state.round1.current, state.round1.limit);
        if (changesCurrentQuestion) resetQuestionTimer(0);
        saveState();
        render();
        renderConfiguration();
        break;
      case "score-up":
        addScore(teamId, 1);
        renderScoreboard();
        break;
      case "score-down":
        addScore(teamId, -1);
        renderScoreboard();
        break;
      case "checkpoint": {
        const questionNumber = state.round1.current + 1;
        const interval = Math.sqrt(state.round1.limit);
        if (questionNumber % interval !== 0) return;
        if (!addScore(state.selectedTeamId, state.roundPoints[0])) return;
        showToast(`${teamById(state.selectedTeamId).name} scored ${pointLabel(state.roundPoints[0])}.`);
        render();
        break;
      }
      case "reveal-question":
        state.round1.questions[state.round1.current].revealed = !state.round1.questions[state.round1.current].revealed;
        saveState();
        renderRound();
        break;
      case "next-question":
        if (!phoneQuizStarted && state.round1.current === 0) {
          showToast("Start the first question after every team is ready.");
          return;
        }
        state.round1.current = Math.min(state.round1.current + 1, state.round1.limit - 1);
        saveState();
        renderRound();
        break;
      case "previous-question":
        state.round1.current = Math.max(0, state.round1.current - 1);
        saveState();
        renderRound();
        break;
      case "association-found": {
        const theme = state.round2.themes[state.round2.activeThemeId];
        if (!theme || theme.found >= 4) return;
        if (!addScore(state.round2.guesserId, state.roundPoints[1])) return;
        theme.found += 1;
        if (theme.found >= 4 && questionTimerIndex === 1) stopQuestionTimer();
        showToast(`${teamById(state.round2.guesserId).name} scored an association.`);
        saveState();
        render();
        break;
      }
      case "association-pass": {
        const theme = state.round2.themes[state.round2.activeThemeId];
        if (!theme) return;
        if (!theme.passed.includes(state.round2.guesserId)) theme.passed.push(state.round2.guesserId);
        const nextId = rotateGuesser(state.round2.guesserId, theme.passed);
        if (theme.passed.length < state.teams.length) {
          state.round2.guesserId = nextId;
          showToast(`${teamById(nextId).name} can try this theme.`);
        } else {
          showToast("Every team has passed on this theme.");
        }
        saveState();
        render();
        break;
      }
      case "toggle-r2-answer":
        state.round2.reveal = !state.round2.reveal;
        saveState();
        renderRound();
        break;
      case "reset-theme-progress": {
        const theme = state.round2.themes[state.round2.activeThemeId];
        if (theme) {
          theme.found = 0;
          theme.passed = [];
        }
        state.round2.guesserId = chooseLowestScoringTeam();
        state.round2.reveal = false;
        resetQuestionTimer(1);
        saveState();
        render();
        break;
      }
      case "wordlinker-solved": {
        const puzzle = state.round3.puzzles[state.round3.activeTeamId];
        const group = puzzle.groups[index];
        if (!group || group.solved || state.teams.every(team => puzzle.passed.includes(team.id))) return;
        if (!addScore(puzzle.guesserId, state.roundPoints[2])) return;
        group.solved = true;
        group.solvedBy = puzzle.guesserId;
        puzzle.passed = [];
        if (puzzle.groups.every(item => item.solved) && questionTimerIndex === 2) stopQuestionTimer();
        saveState();
        render();
        showToast(`${teamById(puzzle.guesserId).name} solved group ${index + 1}.`);
        break;
      }
      case "wordlinker-pass": {
        const puzzle = state.round3.puzzles[state.round3.activeTeamId];
        if (!puzzle.passed.includes(puzzle.guesserId)) puzzle.passed.push(puzzle.guesserId);
        const nextId = rotateGuesser(puzzle.guesserId, puzzle.passed);
        if (puzzle.passed.length < state.teams.length) {
          puzzle.guesserId = nextId;
          saveState();
          render();
          showToast(`${teamById(nextId).name} can try the puzzle.`);
        } else {
          saveState();
          render();
          showToast("Every team has passed on this puzzle.");
        }
        break;
      }
      case "toggle-r3-answer": {
        const puzzle = state.round3.puzzles[state.round3.activeTeamId];
        puzzle.reveal = !puzzle.reveal;
        saveState();
        renderRound();
        break;
      }
      case "reset-wordlinker":
        resetWordPuzzle(state.round3.puzzles[state.round3.activeTeamId], state.round3.activeTeamId);
        resetQuestionTimer(2);
        saveState();
        render();
        break;
      case "picture-solved": {
        const set = state.round4.sets[state.round4.activeTeamId];
        if (set.pictures.length !== PICTURES_PER_TEAM || !set.pictures[set.current] || set.solved.includes(set.current)) return;
        if (!addScore(set.guesserId, state.roundPoints[3])) return;
        set.solved.push(set.current);
        set.current = Math.min(set.current + 1, set.pictures.length - 1);
        if (set.current === set.pictures.length - 1 && set.solved.includes(set.current) && questionTimerIndex === 3) stopQuestionTimer();
        set.revealed = false;
        saveState();
        render();
        showToast(`${teamById(set.guesserId).name} got the picture.`);
        break;
      }
      case "picture-pass": {
        const set = state.round4.sets[state.round4.activeTeamId];
        if (set.pictures.length !== PICTURES_PER_TEAM || set.solved.includes(set.current)) return;
        set.guesserId = rotateGuesser(set.guesserId);
        saveState();
        render();
        showToast(`${teamById(set.guesserId).name} can try the remaining pictures.`);
        break;
      }
      case "toggle-picture-answer": {
        const set = state.round4.sets[state.round4.activeTeamId];
        set.revealed = !set.revealed;
        saveState();
        renderRound();
        break;
      }
      case "next-picture": {
        const set = state.round4.sets[state.round4.activeTeamId];
        set.current = Math.min(set.current + 1, set.pictures.length - 1);
        set.revealed = false;
        saveState();
        renderRound();
        break;
      }
      case "previous-picture": {
        const set = state.round4.sets[state.round4.activeTeamId];
        set.current = Math.max(0, set.current - 1);
        set.revealed = false;
        saveState();
        renderRound();
        break;
      }
      case "remove-picture": {
        const ownerId = configurationDialog.open && configurationDialog.contains(target) ? configurationPictureTeamId : state.round4.activeTeamId;
        const set = state.round4.sets[ownerId];
        if (!set.pictures[index]) return;
        const changesCurrentPicture = ownerId === state.round4.activeTeamId && index <= set.current;
        set.pictures.splice(index, 1);
        set.solved = set.solved.filter(solvedIndex => solvedIndex !== index).map(solvedIndex => solvedIndex > index ? solvedIndex - 1 : solvedIndex);
        if (index < set.current) set.current -= 1;
        set.current = clampIndex(set.current, Math.max(set.pictures.length, 1));
        set.revealed = false;
        if (changesCurrentPicture) resetQuestionTimer(3);
        saveState();
        renderRound();
        if (configurationDialog.open) renderConfiguration();
        break;
      }
      case "toggle-final-answers":
        state.round5.reveal = !state.round5.reveal;
        saveState();
        renderRound();
        break;
      case "remove-final-video": {
        const media = state.round5.media[teamId];
        if (!media) return;
        videoUploads.delete(media);
        const previousId = media.fileId;
        const previousName = media.fileName;
        media.fileId = "";
        media.fileName = "";
        if (!saveState()) {
          media.fileId = previousId;
          media.fileName = previousName;
        }
        renderRound();
        if (configurationDialog.open) renderConfiguration();
        break;
      }
      case "final-association-found": {
        const round = state.round5;
        const teamId = round.activeTeamId;
        const turn = round.turns[teamId];
        const word = round.associations[teamId][index];
        if (!round.running || turn.finished || finalFoundCount(round, teamId) >= FINAL_ASSOCIATIONS) return;
        if (Date.now() >= finalTimerDeadline) {
          passFinalTurn(true);
          return;
        }
        if (!finalThemeReady(teamId) || !word || !word.trim() || finalAssociationGuessed(round, teamId, word, index)) return;
        const points = finalNextPoints(round, teamId);
        if (points === null) {
          showToast("Cannot award points: the next value exceeds the maximum supported value.");
          return;
        }
        if (!addScore(turn.guesserId, points)) return;
        if (!round.found[teamId]) round.found[teamId] = [];
        if (!round.answers[teamId]) round.answers[teamId] = [];
        round.found[teamId].push(index);
        round.answers[teamId].push(word.trim());
        if (finalFoundCount(round, teamId) >= FINAL_ASSOCIATIONS) {
          stopFinalTimer();
          turn.finished = true;
        }
        saveState();
        render();
        showToast(`+${points} for ${teamById(turn.guesserId).name}.`);
        break;
      }
      case "timer-toggle":
        if (state.round5.running) pauseTimer();
        else startTimer();
        break;
      case "question-timer-toggle":
        if (state.currentRound >= 4) return;
        if (state.roundTimers[state.currentRound].running) {
          stopQuestionTimer();
          saveState();
          renderRound();
        } else startQuestionTimer();
        break;
      case "question-timer-reset": {
        if (state.currentRound >= 4) return;
        resetQuestionTimer(state.currentRound);
        saveState();
        renderRound();
        break;
      }
      case "timer-reset": {
        const round = state.round5;
        const turn = round.turns[round.activeTeamId];
        if (turn.finished) return;
        if (round.running && Date.now() >= finalTimerDeadline) {
          passFinalTurn(true);
          return;
        }
        stopFinalTimer();
        turn.remaining = turn.guesserId === round.activeTeamId ? round.seconds : round.seconds / 3;
        round.timeoutNotice = "";
        saveState();
        renderRound();
        break;
      }
      case "final-pass":
        passFinalTurn(state.round5.running && Date.now() >= finalTimerDeadline);
        break;
      case "final-next-team": {
        const round = state.round5;
        const excluded = state.teams.filter(team => team.id === round.activeTeamId || round.turns[team.id].finished || finalFoundCount(round, team.id) >= FINAL_ASSOCIATIONS).map(team => team.id);
        const next = lowestEligibleTeam(excluded);
        if (!next) {
          showToast("There are no other unfinished themes.");
          return;
        }
        if (round.running && Date.now() >= finalTimerDeadline) passFinalTurn(true);
        else stopFinalTimer();
        round.activeTeamId = next.id;
        round.reveal = false;
        round.timeoutNotice = "";
        saveState();
        renderRound();
        break;
      }
      case "projection-toggle":
        state.projection = !state.projection;
        render();
        break;
      case "reset-dialog":
        $("#reset-dialog").showModal();
        break;
    }
  }

  nav.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (button) handleAction(button.dataset.action, button);
  });

  document.addEventListener("input", handleInput);
  document.addEventListener("change", event => {
    if (event.target.id === "import-quizzes" && event.target.files && event.target.files.length) {
      const file = event.target.files[0];
      event.target.value = "";
      importQuizzes(file);
      return;
    }
    handleChange(event);
    if (event.target.dataset.field === "config-r5-video" && event.target.files && event.target.files.length) {
      const file = event.target.files[0];
      event.target.value = "";
      addFinalVideo(file, event.target.dataset.team);
    }
    if ((event.target.id === "picture-upload" || event.target.id === "config-picture-upload") && event.target.files && event.target.files.length) {
      const files = Array.from(event.target.files);
      event.target.value = "";
      const targetState = state;
      const ownerId = event.target.id === "config-picture-upload" ? configurationPictureTeamId : state.round4.activeTeamId;
      const set = state.round4.sets[ownerId];
      if (set.pictures.length + files.length > PICTURES_PER_TEAM) {
        showToast(`Each team can have at most ${PICTURES_PER_TEAM} pictures. Choose ${Math.max(0, PICTURES_PER_TEAM - set.pictures.length)} or fewer.`);
        return;
      }
      Promise.all(files.map(async file => ({ image: await resizeImage(file), answer: "" })))
        .then(pictures => {
          if (state !== targetState || state.round4.sets[ownerId] !== set) {
            showToast("The quiz or team changed while the pictures were loading. Add them again.");
            return;
          }
          if (set.pictures.length + pictures.length > PICTURES_PER_TEAM) {
            showToast(`These pictures were not added because the team would have more than ${PICTURES_PER_TEAM}.`);
            return;
          }
          set.pictures.push(...pictures);
          set.current = Math.min(set.current, set.pictures.length - 1);
          const saved = saveState();
          renderRound();
          if (configurationDialog.open) renderConfiguration();
          if (saved) showToast(`${pictures.length} picture${pictures.length === 1 ? "" : "s"} added for ${teamById(ownerId).name}.`);
        })
        .catch(error => {
          console.error("Could not add the selected quiz picture.", error);
          showToast(error.message || "Could not add that picture.");
        });
    }
  });

  document.addEventListener("click", event => {
    const button = event.target.closest("[data-action]");
    if (button && !nav.contains(button)) handleAction(button.dataset.action, button);
    if (event.target.id === "quizzes-button") {
      configurationTab = "library";
      handleAction("open-configuration", event.target);
    }
    if (event.target.id === "configure-button") handleAction("open-configuration", event.target);
    if (event.target.id === "close-configuration" || event.target.id === "done-configuration") handleAction("close-configuration", event.target);
    if (event.target.id === "projection-toggle") handleAction("projection-toggle", event.target);
    if (event.target.id === "reset-button") handleAction("reset-dialog", event.target);
  });

  configurationDialog.addEventListener("close", () => render());

  $("#confirm-reset").addEventListener("click", event => {
    event.preventDefault();
    $("#reset-dialog").close();
    resetRoundProgress();
  });

  window.addEventListener("beforeunload", () => {
    let stopped = false;
    if (state.round5.running) {
      stopFinalTimer();
      stopped = true;
    }
    if (questionTimerIndex !== undefined) {
      stopQuestionTimer();
      stopped = true;
    }
    if (stopped) saveState();
    if (finalVideoObjectUrl) URL.revokeObjectURL(finalVideoObjectUrl);
  });

  renderPhoneSession();
  render();
  publishPhoneState();
})();
