const questions = [
  { question: "What colour are the berries on a traditional sprig of holly?", answers: ["Red", "Blue", "White", "Gold"], correct: 0 },
  { question: "Which reindeer is famous for a glowing red nose?", answers: ["Dasher", "Rudolph", "Comet", "Blitzen"], correct: 1 },
  { question: "What do people traditionally place on top of a Christmas tree?", answers: ["A bell", "A stocking", "A star or an angel", "A snowflake biscuit"], correct: 2 },
  { question: "In the song, what did Frosty the Snowman have for a nose?", answers: ["A carrot", "A button", "A berry", "A piece of coal"], correct: 1 },
  { question: "What is traditionally pulled apart at a Christmas dinner in the UK?", answers: ["A cracker", "A ribbon", "A stocking", "A wreath"], correct: 0 },
  { question: "Which drink is traditionally left out for Santa in many homes?", answers: ["Lemonade", "Milk", "Orange juice", "Hot chocolate"], correct: 1 },
  { question: "How many doors are on a traditional Advent calendar?", answers: ["12", "25", "24", "31"], correct: 2 },
  { question: "What is the name of the Grinch’s dog?", answers: ["Max", "Buddy", "Rover", "Rudy"], correct: 0 },
  { question: "Which plant might you stand under for a Christmas kiss?", answers: ["Ivy", "Mistletoe", "Rosemary", "Poinsettia"], correct: 1 },
  { question: "What is the day before Christmas called?", answers: ["Boxing Day", "Christmas Eve", "New Year’s Eve", "Advent Sunday"], correct: 1 },
  { question: "Which ballet features the Sugar Plum Fairy?", answers: ["Swan Lake", "Cinderella", "The Nutcracker", "Sleeping Beauty"], correct: 2 },
  { question: "What type of animal pulls Santa’s sleigh?", answers: ["Horses", "Reindeer", "Polar bears", "Penguins"], correct: 1 },
  { question: "In Home Alone, where is Kevin’s family travelling when they leave him behind?", answers: ["Rome", "London", "Paris", "New York"], correct: 2 },
  { question: "What is traditionally hidden inside a Christmas pudding for luck?", answers: ["A coin", "A key", "A button", "A bell"], correct: 0 },
  { question: "Which of these is a popular Christmas plant with red leaves?", answers: ["Daisy", "Poinsettia", "Tulip", "Sunflower"], correct: 1 },
  { question: "What do children often hang up for Santa to fill?", answers: ["Gloves", "Scarves", "Stockings", "Hats"], correct: 2 },
  { question: "What is the name of the snowman in Frozen?", answers: ["Olaf", "Sven", "Kristoff", "Hans"], correct: 0 },
  { question: "In The Twelve Days of Christmas, what is in the pear tree?", answers: ["A robin", "A partridge", "A dove", "A hen"], correct: 1 },
  { question: "Which warm spice is often used in gingerbread?", answers: ["Paprika", "Ginger", "Pepper", "Cumin"], correct: 1 },
  { question: "What shape is a traditional candy cane?", answers: ["A hook", "A star", "A circle", "A heart"], correct: 0 },
  { question: "What is the day after Christmas called in the UK?", answers: ["New Year’s Day", "Boxing Day", "Twelfth Night", "Christmas Eve"], correct: 1 },
  { question: "Which Christmas song begins with ‘You better watch out’?", answers: ["Jingle Bells", "Silent Night", "Santa Claus Is Coming to Town", "Deck the Halls"], correct: 2 },
  { question: "What is Scrooge’s first name in A Christmas Carol?", answers: ["Oliver", "Ebenezer", "Arthur", "Nicholas"], correct: 1 },
  { question: "Which festive decoration is usually shaped like a ring?", answers: ["A wreath", "A stocking", "A bauble", "A cracker"], correct: 0 }
];

const rounds = 4;
const setup = document.querySelector("#setup");
const game = document.querySelector("#game");
const results = document.querySelector("#results");
const teamNames = document.querySelector("#team-names");
const setupError = document.querySelector("#setup-error");
const answers = document.querySelector("#answers");
const feedback = document.querySelector("#feedback");
const nextButton = document.querySelector("#next-question");
let teams = [];
let questionIndex = 0;
let answered = false;

function showScreen(screen) {
  [setup, game, results].forEach((item) => { item.hidden = item !== screen; });
  window.scrollTo(0, 0);
}

function renderScores(container, sorted = false) {
  container.replaceChildren();
  const displayedTeams = sorted ? [...teams].sort((a, b) => b.score - a.score) : teams;
  displayedTeams.forEach((team) => {
    const item = document.createElement("li");
    const name = document.createElement("span");
    const score = document.createElement("strong");
    name.textContent = team.name;
    score.textContent = `${team.score} ${team.score === 1 ? "pt" : "pts"}`;
    item.append(name, score);
    container.append(item);
  });
}

function renderQuestion() {
  const total = teams.length * rounds;
  const current = questions[questionIndex];
  const team = teams[questionIndex % teams.length];
  answered = false;
  document.querySelector("#question-number").textContent = `QUESTION ${questionIndex + 1} OF ${total}`;
  document.querySelector("#round-number").textContent = `ROUND ${Math.floor(questionIndex / teams.length) + 1} OF ${rounds}`;
  document.querySelector("#progress-bar").style.width = `${(questionIndex / total) * 100}%`;
  document.querySelector("#current-team").textContent = team.name;
  document.querySelector("#question-text").textContent = current.question;
  answers.replaceChildren();
  feedback.hidden = true;
  nextButton.hidden = true;
  current.answers.forEach((answer, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "answer";
    const letter = document.createElement("span");
    letter.className = "answer-letter";
    letter.textContent = String.fromCharCode(65 + index);
    const text = document.createElement("span");
    text.textContent = answer;
    button.append(letter, text);
    button.addEventListener("click", () => selectAnswer(index));
    answers.append(button);
  });
  renderScores(document.querySelector("#scoreboard"));
}

function selectAnswer(index) {
  if (answered) return;
  answered = true;
  const current = questions[questionIndex];
  const correct = index === current.correct;
  if (correct) teams[questionIndex % teams.length].score += 1;
  [...answers.children].forEach((button, answerIndex) => {
    button.disabled = true;
    if (answerIndex === current.correct) button.classList.add("correct");
    else if (answerIndex === index) button.classList.add("incorrect");
  });
  feedback.textContent = correct ? "That’s correct! One point for your team." : `Not quite! The answer is ${current.answers[current.correct]}.`;
  feedback.className = `feedback ${correct ? "feedback-correct" : "feedback-incorrect"}`;
  feedback.hidden = false;
  nextButton.hidden = false;
  nextButton.firstChild.textContent = questionIndex + 1 === teams.length * rounds ? "See the results " : "Next question ";
  renderScores(document.querySelector("#scoreboard"));
}

document.querySelector("#setup-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const names = teamNames.value.split("\n").map((name) => name.trim()).filter(Boolean);
  if (names.length < 1 || names.length > 6) {
    setupError.textContent = "Please enter between 1 and 6 team names.";
    return;
  }
  setupError.textContent = "";
  teams = names.map((name) => ({ name, score: 0 }));
  questionIndex = 0;
  renderQuestion();
  showScreen(game);
});

nextButton.addEventListener("click", () => {
  if (!answered) return;
  questionIndex += 1;
  if (questionIndex < teams.length * rounds) {
    renderQuestion();
  } else {
    const best = Math.max(...teams.map((team) => team.score));
    const winners = teams.filter((team) => team.score === best);
    document.querySelector("#winner").textContent = teams.length === 1
      ? `${winners[0].name}, you scored ${best} out of ${rounds}!`
      : winners.length === 1
        ? `${winners[0].name} takes the Christmas crown!`
        : `It’s a tie! Christmas crowns all round for ${winners.map((team) => team.name).join(", ")}.`;
    renderScores(document.querySelector("#final-scores"), true);
    showScreen(results);
  }
});

function resetGame() {
  setupError.textContent = "";
  showScreen(setup);
  teamNames.focus();
}

document.querySelector("#restart-game").addEventListener("click", resetGame);
document.querySelector("#play-again").addEventListener("click", resetGame);
