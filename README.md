# Familiyquiz

A cozy family quiz for Christmas Eve. The quizmaster's browser saves the quiz on the current device. Participants can follow along on phones connected to the same Wi-Fi.

## Run it

Open `index.html` in a modern browser to prepare quizzes without a server. Starting a quiz requires the local server and a participant device for each team.

### Play with phones on local Wi-Fi

1. Install Node.js 18 or newer on the quizmaster's computer if needed. Connect the computer and the teams' phones or laptops to the same trusted Wi-Fi.
2. On Windows, double-click `Start Familiyquiz.cmd` in the `Quizapp` folder. It starts the server and opens the quizmaster page in your default browser. Keep the server window open while playing.
3. If you have quizzes from the original `index.html` page, [transfer them once](#move-existing-quizzes-to-the-wi-fi-version). They do not need to be recreated.
4. Open a **Participants** address printed in the server window on each team's phone or laptop. On Windows, the app recommends active physical network addresses, with Wi-Fi first; other addresses, including virtual adapters, are under **Other network addresses** on the quizmaster page. If multiple addresses are recommended, choose the network your teams use. Allow Node.js through the computer's firewall on the private network if prompted. Guest networks or router settings that isolate devices can prevent devices from connecting.
5. On the quizmaster page, click **Open participant lobby**. Each team selects its team, optionally saves a new name, and presses **Ready**. Only one device can select each team. A team can press **Not ready** to change its mind.
6. When every team is connected and ready, the quizmaster can start the timer for the first question. Until then, the first question is not shown to participants. The scoreboard and current clue update automatically during play.

If the browser does not open automatically, open the **Quizmaster** link printed in the server window. Keep that link private; it is different each time the server starts. If port 3000 is already in use, use the existing server's quizmaster link or close that server before launching again.

Alternatively, open a terminal in the `Quizapp` folder and run `node .\server.js`, then open the printed quizmaster link. Use only one quizmaster tab.

The quizmaster page shows each team's connection and ready status. If a team disconnects or refreshes before the quiz starts, its ready status is cleared; it must reconnect and press **Ready** again. A lost network connection can take up to about 15 seconds to detect. Keep each participant page open while waiting.

**End participant session** returns devices to the waiting screen without resetting quiz progress. Switching quizzes or resetting progress also ends the session. To begin a new session, return to the first question and open the lobby again. Refreshing the same quizmaster tab keeps the session open, but restarting the server requires opening it again.

Participants can select and rename their own team and change its ready status. They receive only the active question or clue, scores, and already-guessed answers—not the answer keys or future clues. Team selection is not a login, and the current clue is visible to everyone connected; this is designed for a trusted local network, not the public internet. If the quizmaster page or server closes, participants stop receiving updates and reconnect when available.

The Windows launcher uses port 3000. Keep using the printed `localhost` quizmaster link and the same port: browser storage is separate for different addresses and ports. To choose another port manually in PowerShell, run `$env:PORT=3001; node .\server.js`.

If the computer changes networks, refresh the quizmaster page to update the suggested participant addresses. The addresses printed in the server window reflect the network at startup.

### Move existing quizzes to the Wi-Fi version

The original `file:` page and the server's `localhost` page have separate browser storage. To bring over existing quizzes:

1. Open the original `index.html` in the same browser as before and refresh it to load the updated app.
2. Open **My quizzes** and choose **Export quizzes**. Keep the downloaded backup private: it contains questions and answer keys.
3. Double-click `Start Familiyquiz.cmd`. On the quizmaster page that opens, go to **My quizzes** and choose the backup using **Import exported quizzes**.

The import opens the exported current quiz and adds its saved quizzes to the library. Any current quiz on the destination is saved in its library first. Pictures and referenced local videos are included; large videos can make the backup large. The original browser data is not deleted. After importing, use the launcher and server page for future edits; repeat the transfer only if you later change the original `file:` version.

## Configure and reuse quizzes

Open **Quizmaster setup** in the top bar to edit the quiz in one place:

- Rename, add, or remove teams (2–8 teams).
- Add and remove To the power of 2 questions, edit their answers, and select a perfect-square question limit.
- Configure each team's Associates theme and four answer keys.
- Edit a separate Wordlinker grid and three groups of four linked words for each team, with a theme for each group. Existing single-grid puzzles become the first team's grid.
- Add 10 Piclinker pictures and their answers for each team. Existing shared pictures become the first team's set; if there are more than 10, remove extras before playing.
- Set a final associations theme and five answers for each team, plus the timer length. Each theme can be text, a YouTube video, or a local video file. An existing shared theme is copied to each team.
- Set a non-negative whole-number point value for each round under **Scoring**. It applies to each correct answer (or each checkpoint in round 1); for Final associations it is the starting value, which doubles for each subsequent correct answer on the same theme. Existing scores are unchanged when values are edited.
- Under **Timers**, set one duration per round. Rounds 1–4 use a timer per question, Associates theme, Wordlinker grid, or Piclinker picture respectively. The quizmaster starts, pauses, and resets them manually; changing a duration resets that round's timer. When time runs out, the quizmaster and phones see a notice, and the quizmaster decides when to continue. Moving to a different question, theme, grid, or picture resets that timer. Final associations retains its existing per-theme and handoff rules.

Choose **My quizzes** to create a named quiz or switch between quizzes. The current quiz is saved automatically; switching saves its content, teams, scores, and progress before opening the other quiz. A running timer is paused when switching. You can delete a quiz after switching to another one. Existing saved quiz templates remain available; their scores start at zero the first time they are opened.

## The five rounds

1. **To the power of 2** — pick a perfect-square question count. Points can be awarded at each square-root checkpoint.
2. **Associates** — set a theme and four accepted associations for each team. Give up to let another team try.
3. **Wordlinker** — choose a team's 3 by 4 grid, containing three groups of four words. Teams earn points for each group and its theme they find and can pass to another team. Each grid keeps its own progress.
4. **Piclinker** — choose a team's set of 10 picture clues. The team starts guessing, and can pass the remaining pictures to another team; each correct answer earns points. Each set keeps its own progress.
5. **Final associations** — the lowest-scoring team's theme is played first, with its owner guessing first. The quizmaster opens the answer key and marks each correct answer; its value doubles after each correct answer on that theme (for example 10, 20, 40). If the team gives up or time expires, the lowest-scoring team that has not already passed on that theme gets one third of the original time to try the remaining answers, continuing the same points sequence. Ties follow team order. A theme ends when all five answers are found or all teams have passed. Each theme keeps its own progress, and the next theme button chooses the lowest-scoring unfinished theme.

The live scoreboard also has quick team-name and score controls. Quiz content, progress, and the saved quiz library are stored in the quizmaster browser's local storage. Picture files are resized and stored locally in that browser. Projection mode hides quizmaster-only controls and answer keys.

## Notes

- For phone play, the local server holds the current participant-visible clue and scores in memory and sends them to connected phones. It does not store the full quiz or send data to an internet service.
- The saved quiz library is local to the browser and device; it is not synchronized to GitHub or another device.
- Browser storage can be cleared independently of the project files.
- Local videos are stored separately in this browser's IndexedDB and stay on this device. Removing or replacing a video does not erase its stored copy, because saved quizzes may still reference it; clearing site data removes videos as well as quizzes. Large files may exceed available browser storage.
- YouTube videos require internet access and may be unavailable for embedding; use the provided YouTube link if necessary. Loading YouTube contacts YouTube.
