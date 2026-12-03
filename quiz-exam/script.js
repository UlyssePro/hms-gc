const questions = [
  // --- HARDWARE : NIVEAU DÉBUTANT / FACILE (10 questions) ---
  {
    topic: "Hardware",
    question:
      "Quel périphérique utilise-t-on pour écrire du texte et des chiffres sur l'ordinateur ?",
    hint: "Il possède des touches avec des lettres (AZERTY ou QWERTY).",
    ans: "TGUgY2xhdmllcg==",
  },
  {
    topic: "Hardware",
    question:
      "Quel périphérique permet de déplacer le curseur (la flèche) et de cliquer sur l'écran ?",
    hint: "Son nom rappelle un petit animal.",
    ans: "TGEgc291cmlz",
  },
  {
    topic: "Hardware",
    question:
      "Quel appareil permet d'afficher visuellement ce que fait l'ordinateur ?",
    hint: "Il ressemble à une télévision posée sur le bureau.",
    ans: "TCfDqWNyYW4gKG91IGxlIG1vbml0ZXVyKQ==",
  },
  {
    topic: "Hardware",
    question:
      "Quel appareil permet de sortir un document informatique sur une feuille de papier ?",
    hint: "Elle utilise des cartouches d'encre ou du toner.",
    ans: "TCdpbXByaW1hbnRl",
  },
  {
    topic: "Hardware",
    question:
      "Quel composant est considéré comme le « cerveau » de l'ordinateur ?",
    hint: "Son abréviation est CPU.",
    ans: "TGUgcHJvY2Vzc2V1cg==",
  },
  {
    topic: "Hardware",
    question:
      "Quel composant sert à stocker de façon permanente tous vos fichiers (photos, vidéos, logiciels) ?",
    hint: "Il en existe deux types principaux : le HDD et le SSD.",
    ans: "TGUgZGlzcXVlIGR1ciAob3UgbGUgU1NEKQ==",
  },
  {
    topic: "Hardware",
    question:
      "Comment s'appelle la mémoire temporaire de l'ordinateur qui se vide dès qu'on l'éteint ?",
    hint: "Son sigle est composé de 3 lettres : R.A.M.",
    ans: "TGEgbcOpbW9pcmUgdml2ZSAoUkFNKQ==",
  },
  {
    topic: "Hardware",
    question:
      "Quel périphérique permet d'enregistrer sa voix ou des sons dans l'ordinateur ?",
    hint: "On parle dedans lors d'un appel vidéo.",
    ans: "TGUgbWljcm9waG9uZSAob3UgbWljcm8p",
  },
  {
    topic: "Hardware",
    question:
      "Quel périphérique permet d'écouter la musique ou le son d'une vidéo ?",
    hint: "On peut utiliser un casque audio ou ces boîtiers posés à côté de l'écran.",
    ans: "TGVzIGhhdXQtcGFybGV1cnMgKG91IGVuY2VpbnRlcyAvIGNhc3F1ZSk=",
  },
  {
    topic: "Hardware",
    question:
      "Comment s'appelle la petite caméra placée au-dessus de l'écran d'un ordinateur portable ?",
    hint: "Elle sert pour les visioconférences.",
    ans: "TGEgd2ViY2Ft",
  },

  // --- BUREAUTIQUE : WORD FACILE (5 questions) ---
  {
    topic: "Bureautique - Word",
    question: "À quoi sert principalement le logiciel Microsoft Word ?",
    hint: "On l'utilise pour rédiger des lettres, des devoirs ou des rapports.",
    ans: "w4Agw6ljcmlyZSBldCBtZXR0cmUgZW4gZm9ybWUgZHUgdGV4dGUgKHRyYWl0ZW1lbnQgZGUgdGV4dGUp",
  },
  {
    topic: "Bureautique - Word",
    question:
      "Dans Word, quelle lettre (souvent en gras sur un bouton) permet de mettre un texte en gras ?",
    hint: "C'est la première lettre du mot « Gras ».",
    ans: "TGUgYm91dG9uIEc=",
  },
  {
    topic: "Bureautique - Word",
    question:
      "Dans Word, quelle lettre penchée permet de mettre un texte en italique ?",
    hint: "C'est la première lettre du mot « Italique ».",
    ans: "TGUgYm91dG9uIEk=",
  },
  {
    topic: "Bureautique - Word",
    question:
      "Dans Word, quelle lettre avec un trait en dessous permet de souligner un mot ou un titre ?",
    hint: "C'est la première lettre du mot « Souligné ».",
    ans: "TGUgYm91dG9uIFM=",
  },
  {
    topic: "Bureautique - Word",
    question:
      "Quelle touche du clavier utilise-t-on dans Word pour effacer une lettre située à gauche du curseur ?",
    hint: "Elle est située en haut à droite des lettres et comporte une flèche vers la gauche.",
    ans: "TGEgdG91Y2hlIFJldG91ciBhcnJpw6hyZSAoQmFja3NwYWNlKQ==",
  },

  // --- CLAVIER & RACCOURCIS SIMPLES (5 questions) ---
  {
    topic: "Clavier et Raccourcis",
    question:
      "Quelle grande touche en bas du clavier permet de mettre un espace entre deux mots ?",
    hint: "C'est la touche la plus longue du clavier.",
    ans: "TGEgYmFycmUgZCfDqXNwYWNlbWVudCAoYmFycmUgZCdlc3BhY2Up",
  },
  {
    topic: "Clavier et Raccourcis",
    question:
      "Quelle touche du clavier permet d'aller à la ligne ou de valider un choix ?",
    hint: "Elle porte souvent une flèche coudée vers la gauche.",
    ans: "TGEgdG91Y2hlIEVudHLDqWUgKEVudGVyKQ==",
  },
  {
    topic: "Clavier et Raccourcis",
    question: "Quel raccourci clavier permet de copier un texte sélectionné ?",
    hint: "Ctrl + la première lettre de « Copier ».",
    ans: "Q3RybCArIEM=",
  },
  {
    topic: "Clavier et Raccourcis",
    question: "Quel raccourci clavier permet de coller un texte déjà copié ?",
    hint: "Ctrl + V.",
    ans: "Q3RybCArIFY=",
  },
  {
    topic: "Clavier et Raccourcis",
    question:
      "Quel raccourci clavier permet d'annuler une erreur que l'on vient de faire ?",
    hint: "Ctrl + Z.",
    ans: "Q3RybCArIFo=",
  },
];

// Code PIN Professeur encodé ("2026" -> "MjAyNg==")
const PROF_PIN_ENCODED = "MjAyNg==";

function shuffleQuestions(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

function decodeAnswer(base64Str) {
  const binary = atob(base64Str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

shuffleQuestions(questions);

const TIME_PER_QUESTION = 180; // 3 minutes (03:00) par question
const HINT_DELAY = 60; // Délai de 1 minute (60s) avant d'afficher l'indice

let currentIndex = 0;
let timeLeft = TIME_PER_QUESTION;
let timerInterval = null;

const timerDisplay = document.getElementById("timer-display");
const progressText = document.getElementById("progress-text");
const progressFill = document.getElementById("progress-fill");
const topicBadge = document.getElementById("topic-badge");
const questionText = document.getElementById("question-text");
const hintBox = document.getElementById("hint-box");
const nextBtn = document.getElementById("next-btn");
const restartBtn = document.getElementById("restart-btn");
const correctionList = document.getElementById("correction-list");

const pinLockBox = document.getElementById("pin-lock-box");
const correctionContent = document.getElementById("correction-content");
const pinInput = document.getElementById("pin-input");
const unlockBtn = document.getElementById("unlock-btn");
const pinError = document.getElementById("pin-error");

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function startTimer() {
  clearInterval(timerInterval);
  timeLeft = TIME_PER_QUESTION;
  timerDisplay.classList.remove("warning");
  timerDisplay.textContent = `⏱️ ${formatTime(timeLeft)}`;

  timerInterval = setInterval(() => {
    timeLeft--;
    timerDisplay.textContent = `⏱️ ${formatTime(timeLeft)}`;

    // Débloque l'indice automatiquement après 1 minute de réflexion (quand il reste 120s)
    if (timeLeft === TIME_PER_QUESTION - HINT_DELAY) {
      const q = questions[currentIndex];
      hintBox.textContent = "💡 Indice : " + q.hint;
      hintBox.style.opacity = "1";
    }

    // Alerte visuelle dans les 30 dernières secondes
    if (timeLeft <= 30) {
      timerDisplay.classList.add("warning");
    }

    // Passage automatique à la question suivante à 00:00
    if (timeLeft <= 0) {
      clearInterval(timerInterval);
      goToNextQuestion();
    }
  }, 1000);
}

function goToNextQuestion() {
  currentIndex++;
  if (currentIndex < questions.length) {
    loadQuestion();
  } else {
    showLockScreen();
  }
}

function loadQuestion() {
  const q = questions[currentIndex];

  progressText.textContent = `Question ${currentIndex + 1} / ${questions.length}`;
  progressFill.style.width = `${(currentIndex / questions.length) * 100}%`;
  topicBadge.textContent = q.topic;
  questionText.textContent = q.question;

  // Affiche un message d'attente pendant la 1re minute de réflexion
  hintBox.style.display = "block";
  hintBox.style.opacity = "0.75";
  hintBox.textContent =
    "⏳ Réfléchissez... L'indice apparaîtra automatiquement après 1 minute.";

  nextBtn.textContent =
    currentIndex === questions.length - 1
      ? "Terminer le quiz"
      : "Question suivante →";

  startTimer();
}

nextBtn.addEventListener("click", () => {
  clearInterval(timerInterval);
  goToNextQuestion();
});

function showLockScreen() {
  clearInterval(timerInterval);
  document.getElementById("quiz-screen").style.display = "none";
  document.getElementById("score-screen").style.display = "block";

  pinLockBox.style.display = "block";
  correctionContent.style.display = "none";
  pinInput.value = "";
  pinError.style.display = "none";
}

function checkPin() {
  if (btoa(pinInput.value.trim()) === PROF_PIN_ENCODED) {
    pinLockBox.style.display = "none";
    pinError.style.display = "none";
    renderCorrection();
    correctionContent.style.display = "block";
  } else {
    pinError.style.display = "block";
    pinInput.value = "";
    pinInput.focus();
  }
}

unlockBtn.addEventListener("click", checkPin);

pinInput.addEventListener("keypress", (e) => {
  if (e.key === "Enter") {
    checkPin();
  }
});

function renderCorrection() {
  correctionList.innerHTML = "";
  questions.forEach((q, idx) => {
    const item = document.createElement("div");
    item.className = "correction-item";

    const qDiv = document.createElement("div");
    qDiv.className = "correction-q";
    qDiv.textContent = `${idx + 1}. [${q.topic}] ${q.question}`;

    const aDiv = document.createElement("div");
    aDiv.className = "correction-a";
    aDiv.textContent = `✅ Réponse : ${decodeAnswer(q.ans)}`;

    item.appendChild(qDiv);
    item.appendChild(aDiv);
    correctionList.appendChild(item);
  });
}

restartBtn.addEventListener("click", () => {
  shuffleQuestions(questions);
  currentIndex = 0;
  document.getElementById("score-screen").style.display = "none";
  document.getElementById("quiz-screen").style.display = "block";
  loadQuestion();
});

loadQuestion();
