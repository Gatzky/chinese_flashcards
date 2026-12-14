let ratingFeedbackId = 0;
const ratingFeedbackDuration = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 320;
const simplifiedCharacterConverter = window.OpenCC.Converter({ from: "tw", to: "cn" });
const traditionalCharacterConverter = window.OpenCC.Converter({ from: "cn", to: "tw" });

function characterTextVariants(text) {
  const simplified = simplifiedCharacterConverter(text);
  const traditional = traditionalCharacterConverter(text);
  return { simplified, traditional };
}

function renderHanzi(primary, pair, pairSimplified, pairTraditional, text) {
  const variants = characterTextVariants(text);
  const showPair = store.characterMode === "both" && variants.simplified !== variants.traditional;
  primary.hidden = showPair;
  pair.hidden = !showPair;
  if (showPair) {
    pairSimplified.textContent = variants.simplified;
    pairTraditional.textContent = variants.traditional;
    const characterCount = Array.from(variants.simplified).length;
    pair.classList.toggle("hanzi-pair-multiple", characterCount > 1);
    pair.classList.toggle("hanzi-pair-long", characterCount > 2);
  } else {
    primary.textContent = store.characterMode === "traditional"
      ? variants.traditional
      : variants.simplified;
  }
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickSessionCards(cards, size) {
  const masteryGroups = new Map();
  cards.forEach((card) => {
    const mastery = card.mastery ?? (card.attempts ? (card.misses ? 1 : 3) : 0);
    if (!masteryGroups.has(mastery)) masteryGroups.set(mastery, []);
    masteryGroups.get(mastery).push(card);
  });

  const ordered = [...masteryGroups.keys()]
    .sort((a, b) => a - b)
    .flatMap((mastery) => {
      const missGroups = new Map();
      masteryGroups.get(mastery).forEach((card) => {
        if (!missGroups.has(card.misses)) missGroups.set(card.misses, []);
        missGroups.get(card.misses).push(card);
      });
      return [...missGroups.keys()]
        .sort((a, b) => b - a)
        .flatMap((misses) => shuffle(missGroups.get(misses)));
    })
    .map(cloneStudyCard);

  if (!size || size >= ordered.length) return ordered;
  return ordered.slice(0, size);
}

function renderSessionSizeControls() {
  sessionSizeInput.value = store.sessionSize === 0 ? "" : String(store.sessionSize);
  sessionSizeControl.hidden = store.sessionMode !== "count";
  sessionModeButtons.forEach((button) => {
    const option = button.dataset.sessionModeOption;
    const isPressed = option === "unseen"
      ? ["unseen", "unseen-and-needs-practice"].includes(store.sessionMode)
      : option === "needs-practice"
        ? ["needs-practice", "unseen-and-needs-practice"].includes(store.sessionMode)
        : option === store.sessionMode;
    button.setAttribute("aria-pressed", String(isPressed));
  });
}

function renderStudyDeckPicker() {
  studyDeckSelect.replaceChildren();
  if (store.studyAllDecks && store.selectedDeckIds.length > 1) {
    const selectedOption = document.createElement("option");
    selectedOption.value = "";
    selectedOption.textContent = `Selected decks (${store.selectedDeckIds.length})`;
    selectedOption.disabled = true;
    studyDeckSelect.appendChild(selectedOption);
  }
  store.decks.forEach((deckItem) => {
    const option = document.createElement("option");
    option.value = deckItem.id;
    option.textContent = deckItem.name;
    studyDeckSelect.appendChild(option);
  });
  studyDeckSelect.value = store.studyAllDecks ? "" : store.activeId;
  studyDeckSelect.disabled = store.decks.length < 2;
}

function renderStats() {
  const counts = { perfect: 0, known: 0, unseen: 0, unsure: 0, noIdea: 0 };
  const addMastery = (mastery) => {
    if (mastery === 4) counts.perfect += 1;
    else if (mastery === 3) counts.known += 1;
    else if (mastery === 0) counts.unseen += 1;
    else if (mastery === 2) counts.unsure += 1;
    else if (mastery === 1) counts.noIdea += 1;
  };

  if (!store.studyAllDecks) {
    activeDeck().cards.forEach((card) => addMastery(card.mastery));
  } else {
    const selectedIds = new Set(store.selectedDeckIds);
    const cardsByHanzi = new Map();
    store.decks.forEach((deckItem) => {
      if (!selectedIds.has(deckItem.id)) return;
      deckItem.cards.forEach((card) => {
        const existing = cardsByHanzi.get(card.hanzi);
        if (!existing) {
          cardsByHanzi.set(card.hanzi, {
            masteryScore: card.masteryScore,
            attempts: card.attempts,
          });
          return;
        }
        existing.masteryScore = Math.min(existing.masteryScore, card.masteryScore);
        existing.attempts = Math.max(existing.attempts, card.attempts);
      });
    });
    cardsByHanzi.forEach((card) => {
      addMastery(masteryForScore(card.masteryScore, card.attempts));
    });
  }

  statsPerfectEl.textContent = String(counts.perfect);
  statsKnownEl.textContent = String(counts.known);
  statsUnseenEl.textContent = String(counts.unseen);
  statsUnsureEl.textContent = String(counts.unsure);
  statsNoIdeaEl.textContent = String(counts.noIdea);
}

function currentCard() {
  return deck[index];
}

function renderCardTooltip(tooltip, content, source) {
  tooltip.replaceChildren();
  if (content) {
    const text = document.createElement("div");
    text.className = "card-tooltip-content";
    const variants = characterTextVariants(content);
    text.textContent = store.characterMode === "traditional"
      ? variants.traditional
      : variants.simplified;
    tooltip.appendChild(text);
    if (store.characterMode === "both" && variants.simplified !== variants.traditional) {
      const alternate = document.createElement("div");
      alternate.className = "card-tooltip-alternate";
      alternate.textContent = `Traditional: ${variants.traditional}`;
      tooltip.appendChild(alternate);
    }
  }
  if (!source) return;

  const disclosure = document.createElement("details");
  disclosure.className = "card-tooltip-source";
  const summary = document.createElement("summary");
  summary.textContent = "Source";
  disclosure.appendChild(summary);

  const match = source.match(/^(https?:\/\/\S+?)(?:\s+\((.*)\))?$/);
  if (match) {
    const link = document.createElement("a");
    link.href = match[1];
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = match[2] || "Open source";
    disclosure.appendChild(link);
  } else {
    const citation = document.createElement("span");
    citation.textContent = source;
    disclosure.appendChild(citation);
  }
  tooltip.appendChild(disclosure);
}

function updateCardTools(card) {
  speakBtn.disabled = !card || !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window);
  removeCurrentCardBtn.disabled = !card;
  sentenceBtn.disabled = !card?.sentence;
  etymologyBtn.disabled = !card?.etymology;
  renderCardTooltip(sentenceTooltipEl, card?.sentence, card?.sentenceSource);
  renderCardTooltip(etymologyTooltipEl, card?.etymology, card?.etymologySource);
  sentenceBtn.setAttribute("aria-expanded", "false");
  etymologyBtn.setAttribute("aria-expanded", "false");
  speakBtn.classList.remove("is-speaking");
}

function toggleCardTooltip(button) {
  const willExpand = button.getAttribute("aria-expanded") !== "true";
  sentenceBtn.setAttribute("aria-expanded", "false");
  etymologyBtn.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-expanded", String(willExpand));
}

function renderCard() {
  speechRequestId += 1;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  deckTitle.textContent = store.studyAllDecks
    ? store.selectedDeckIds.map((id) => deckById(id).name).join(", ")
    : activeDeck().name;
  cardEl.classList.add("is-changing");
  ratingFeedbackId += 1;
  cardEl.classList.remove(
    "is-transitioning",
    "is-phase-changing",
    "is-advancing",
    "is-entering",
    "is-rating-flashing",
    "is-rating-known",
    "is-rating-unknown",
  );
  ratingTutorialEl.hidden = true;
  void cardEl.offsetWidth;
  cardEl.classList.remove("is-flipped");
  phase = 0;
  previousBtn.disabled = index === 0 || !deck.length;
  previousDetailsBtn.disabled = previousBtn.disabled;
  actionsEl.hidden = false;
  updateCardTools(null);
  detailsEl.hidden = true;

  if (!deck.length) {
    renderHanzi(hanziEl, hanziPairEl, hanziPairSimplifiedEl, hanziPairTraditionalEl, "空");
    renderHanzi(hanziBackEl, hanziBackPairEl, hanziBackPairSimplifiedEl, hanziBackPairTraditionalEl, "空");
    pinyinEl.textContent = "";
    meaningEl.textContent = "This deck is empty";
    frontHint.textContent = "Import a .json file to add cards";
    progressEl.textContent = "0 / 0";
    knownBtn.disabled = true;
    unknownBtn.disabled = true;
    previousBtn.disabled = true;
    previousDetailsBtn.disabled = true;
    cardEl.disabled = true;
    pinyinEl.hidden = true;
    meaningEl.hidden = true;
    noteEl.textContent = "Choose another deck or import cards.";
    window.setTimeout(() => cardEl.classList.remove("is-changing"), 0);
    return;
  }

  const card = currentCard();
  updateCardTools(card);
  cardEl.disabled = false;
  renderHanzi(hanziEl, hanziPairEl, hanziPairSimplifiedEl, hanziPairTraditionalEl, card.hanzi);
  renderHanzi(hanziBackEl, hanziBackPairEl, hanziBackPairSimplifiedEl, hanziBackPairTraditionalEl, card.hanzi);
  pinyinEl.textContent = card.pinyin;
  meaningEl.textContent = card.meaning;
  pinyinEl.hidden = true;
  meaningEl.hidden = true;
  phaseLabelEl.textContent = store.studyMode === "two" ? "Pinyin + meaning" : "Pinyin";
  frontHint.textContent = "Click to reveal pinyin";
  progressEl.textContent = `${index + 1} / ${deck.length} · character`;
  knownBtn.disabled = true;
  unknownBtn.disabled = true;
  noteEl.textContent = "Try to read the character first.";
  window.setTimeout(() => cardEl.classList.remove("is-changing"), 0);
}

function flipCard() {
  if (!deck.length || phase !== 0) return;
  phase = 1;
  cardEl.classList.add("is-changing");
  void cardEl.offsetWidth;
  cardEl.classList.add("is-flipped");
  window.setTimeout(() => cardEl.classList.remove("is-changing"), 0);
  pinyinEl.hidden = false;
  meaningEl.hidden = store.studyMode !== "two";
  phaseLabelEl.textContent = store.studyMode === "two" ? "Pinyin + meaning" : "Pinyin";
  if (store.studyMode === "two") {
    progressEl.textContent = `${index + 1} / ${deck.length} · pinyin + meaning`;
  } else {
    progressEl.textContent = `${index + 1} / ${deck.length} · pinyin`;
  }
  knownBtn.disabled = false;
  unknownBtn.disabled = false;
  noteEl.textContent = store.studyMode === "two"
    ? "Do you know the pinyin and meaning?"
    : "Do you know the pinyin?";
  showRatingTutorialIfNeeded();
  if (store.autoPlayPronunciation) speakCard(currentCard().hanzi);
}

function handleCardClick(event) {
  if (!deck.length ||
    cardEl.classList.contains("is-transitioning") ||
    cardEl.classList.contains("is-rating-flashing")) return;
  const isKeyboardClick = event.detail === 0;
  if (isKeyboardClick) {
    if (phase === 0) flipCard();
    return;
  }

  if (phase === 0) {
    flipCard();
    return;
  }

  const rect = cardEl.getBoundingClientRect();
  const isKnown = event.clientX >= rect.left + rect.width / 2;
  if (phase === 1 || phase === 2) {
    answer(isKnown);
  } else if (phase === 3) {
    animateCardAdvance();
  }
}

function showMeaningPhase() {
  phase = 2;
  pinyinEl.hidden = true;
  meaningEl.hidden = false;
  phaseLabelEl.textContent = "Meaning";
  progressEl.textContent = `${index + 1} / ${deck.length} · meaning`;
  noteEl.textContent = "Do you know the meaning?";
  knownBtn.disabled = true;
  unknownBtn.disabled = true;

  const onAnimationEnd = (event) => {
    if (event.target !== meaningEl) return;
    meaningEl.removeEventListener("animationend", onAnimationEnd);
    if (!cardEl.classList.contains("is-phase-changing")) return;
    cardEl.classList.remove("is-transitioning", "is-phase-changing");
    if (!cardEl.classList.contains("is-rating-flashing")) {
      knownBtn.disabled = false;
      unknownBtn.disabled = false;
    }
  };
  meaningEl.addEventListener("animationend", onAnimationEnd);
  void meaningEl.offsetWidth;
  cardEl.classList.add("is-transitioning", "is-phase-changing");
}

function animateCardAdvance() {
  const onExitAnimationEnd = (event) => {
    if (event.target !== cardEl || event.animationName !== "card-advance-out") return;
    cardEl.removeEventListener("animationend", onExitAnimationEnd);
    if (!cardEl.classList.contains("is-advancing")) return;
    cardEl.classList.remove("is-advancing");
    advanceCard();

    if (!summaryEl.hidden) {
      cardEl.classList.remove("is-transitioning");
      return;
    }

    const onEnterAnimationEnd = (enterEvent) => {
      if (enterEvent.target !== cardEl || enterEvent.animationName !== "card-advance-in") return;
      cardEl.removeEventListener("animationend", onEnterAnimationEnd);
      cardEl.classList.remove("is-transitioning", "is-entering");
    };
    cardEl.addEventListener("animationend", onEnterAnimationEnd);
    cardEl.classList.add("is-transitioning", "is-entering");
  };
  cardEl.addEventListener("animationend", onExitAnimationEnd);
  cardEl.classList.add("is-transitioning", "is-advancing");
  knownBtn.disabled = true;
  unknownBtn.disabled = true;
  removeCurrentCardBtn.disabled = true;
  nextBtn.disabled = true;
}

function showRatingFeedback(isKnown) {
  const feedbackId = ++ratingFeedbackId;
  const ratingClass = isKnown ? "is-rating-known" : "is-rating-unknown";
  cardEl.classList.add("is-rating-flashing", ratingClass);
  window.setTimeout(() => {
    if (feedbackId !== ratingFeedbackId) return;
    cardEl.classList.remove("is-rating-flashing", ratingClass);
    if (phase === 2 && !cardEl.classList.contains("is-phase-changing")) {
      knownBtn.disabled = false;
      unknownBtn.disabled = false;
    }
    if (phase === 3 && !detailsEl.hidden) nextBtn.disabled = false;
  }, ratingFeedbackDuration);
}

function ratingTutorialStorageKey() {
  return signedInUser
    ? `${STORAGE_KEY}:rating-tutorial:${signedInUser.uid}`
    : `${STORAGE_KEY}:rating-tutorial:guest`;
}

function showRatingTutorialIfNeeded() {
  if (localStorage.getItem(ratingTutorialStorageKey()) === "seen") return;
  ratingTutorialEl.hidden = false;
}

function dismissRatingTutorial() {
  if (ratingTutorialEl.hidden) return;
  ratingTutorialEl.hidden = true;
  localStorage.setItem(ratingTutorialStorageKey(), "seen");
}

function speakCard(hanzi) {
  if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;
  const requestId = ++speechRequestId;
  window.speechSynthesis.cancel();
  speakBtn.classList.remove("is-speaking");
  const utterance = new SpeechSynthesisUtterance(hanzi);
  utterance.lang = "zh-CN";
  utterance.rate = 0.9;
  const clearSpeakingState = () => {
    if (requestId === speechRequestId) speakBtn.classList.remove("is-speaking");
  };
  utterance.onstart = () => {
    if (requestId === speechRequestId) speakBtn.classList.add("is-speaking");
  };
  utterance.onend = clearSpeakingState;
  utterance.onerror = clearSpeakingState;
  window.speechSynthesis.speak(utterance);
}

function recordRating(card, didKnow) {
  const sourceDeckIds = card.sourceDeckIds || [activeDeck().id];
  const sourceCards = [];
  const sourceSnapshots = [];
  const studyCardSnapshot = {
    masteryScore: card.masteryScore,
    misses: card.misses,
    attempts: card.attempts,
    mastery: card.mastery,
    progressUpdatedAt: card.progressUpdatedAt,
  };
  const progressUpdatedAt = Date.now();
  sourceDeckIds.forEach((deckId) => {
    const sourceDeck = store.decks.find((deckItem) => deckItem.id === deckId);
    sourceDeck?.cards.filter((item) => item.hanzi === card.hanzi).forEach((stored) => {
      sourceSnapshots.push({
        deckId,
        values: {
          masteryScore: stored.masteryScore,
          misses: stored.misses,
          attempts: stored.attempts,
          mastery: stored.mastery,
          progressUpdatedAt: stored.progressUpdatedAt,
        },
      });
      stored.masteryScore = nextMastery(stored.masteryScore, didKnow);
      stored.misses = didKnow
        ? Math.max(0, (stored.misses || 0) - 1)
        : Math.min(4, (stored.misses || 0) + 1);
      stored.attempts = (stored.attempts || 0) + 1;
      stored.mastery = masteryForScore(stored.masteryScore, stored.attempts);
      stored.progressUpdatedAt = progressUpdatedAt;
      sourceCards.push(stored);
    });
  });
  card.masteryScore = sourceCards.length
    ? Math.min(...sourceCards.map((sourceCard) => sourceCard.masteryScore))
    : nextMastery(card.masteryScore, didKnow);
  card.misses = sourceCards.length
    ? Math.max(...sourceCards.map((sourceCard) => sourceCard.misses))
    : didKnow
      ? Math.max(0, (card.misses || 0) - 1)
      : Math.min(4, (card.misses || 0) + 1);
  card.attempts = sourceCards.length
    ? Math.max(...sourceCards.map((sourceCard) => sourceCard.attempts))
    : (card.attempts || 0) + 1;
  card.mastery = masteryForScore(card.masteryScore, card.attempts);
  card.progressUpdatedAt = progressUpdatedAt;
  saveStore();
  renderStats();
  return { sourceSnapshots, studyCardSnapshot };
}

function updateSessionAnswerCounts() {
  knownAnswers = 0;
  unknownAnswers = 0;
  answerHistory.forEach((item) => {
    if (item.isKnown) knownAnswers += 1;
    else unknownAnswers += 1;
  });
}

function nextMastery(mastery, didKnow) {
  return Math.max(-4, Math.min(5, mastery + (didKnow ? 1 : -1)));
}

function answer(isKnown) {
  if ((phase !== 1 && phase !== 2) ||
    !deck.length ||
    cardEl.classList.contains("is-rating-flashing")) return;

  const card = currentCard();
  const rating = recordRating(card, isKnown);
  answerHistory.push({ hanzi: card.hanzi, isKnown, ...rating });
  if (isKnown) knownAnswers += 1;
  else unknownAnswers += 1;
  showRatingFeedback(isKnown);
  dismissRatingTutorial();

  if (phase === 1 && store.studyMode === "three") {
    showMeaningPhase();
    return;
  }

  showCardDetails();
}

function showCardDetails() {
  phase = 3;
  actionsEl.hidden = true;
  const card = currentCard();
  const hasDetails = Boolean(card.sentence || card.etymology);
  if (!hasDetails) {
    noteEl.textContent = "Answer saved. Moving to the next card...";
    animateCardAdvance();
    return;
  }

  detailsEl.hidden = false;
  nextBtn.textContent = index + 1 === deck.length ? "Finish session" : "Next";
  nextBtn.disabled = cardEl.classList.contains("is-rating-flashing");
  noteEl.textContent = `Answer saved. Review the details, then select "${nextBtn.textContent}".`;
}

function advanceCard() {
  detailsEl.hidden = true;
  index += 1;
  if (index >= deck.length) {
    showSummary();
    return;
  }

  renderCard();
}

function removeCurrentCardFromDeck() {
  const card = currentCard();
  if (!card) return;

  const sourceDeckIds = card.sourceDeckIds || [activeDeck().id];
  const sourceDecks = sourceDeckIds
    .map((deckId) => store.decks.find((deckItem) => deckItem.id === deckId))
    .filter((deckItem) => deckItem?.cards.some((item) => item.hanzi === card.hanzi));
  if (!sourceDecks.length) {
    window.alert(`"${card.hanzi}" is no longer in the selected deck.`);
    return;
  }

  const deckNames = sourceDecks.map((deckItem) => `• ${deckItem.name}`).join("\n");
  const confirmed = window.confirm(
    `Permanently remove "${card.hanzi}" from the following deck(s)?\n\n${deckNames}\n\nThis cannot be undone.`,
  );
  if (!confirmed) return;

  sourceDecks.forEach((sourceDeck) => {
    sourceDeck.cards = sourceDeck.cards.filter((item) => item.hanzi !== card.hanzi);
  });
  deck.splice(index, 1);
  answerHistory = answerHistory.filter((item) => item.hanzi !== card.hanzi);
  updateSessionAnswerCounts();
  saveStore();
  renderStats();
  renderDeckList();

  if (!deck.length) {
    showSummary();
    return;
  }
  if (index >= deck.length) {
    showSummary();
    return;
  }
  renderCard();
}

function showSummary() {
  appEl.classList.add("hidden");
  summaryEl.classList.remove("hidden");
  summaryEl.hidden = false;
  const missedHanzi = new Set(
    answerHistory.filter((item) => !item.isKnown).map((item) => item.hanzi),
  );
  unknown = deck.filter((card) => missedHanzi.has(card.hanzi)).map(cloneStudyCard);
  scoreEl.textContent = `Cards known: ${knownAnswers} of ${knownAnswers + unknownAnswers}.`;
  summaryPreviousBtn.disabled = index === 0;
  retryUnknownBtn.disabled = unknown.length === 0;
}

function startSession(cards) {
  deck = shuffle(cards).map(cloneStudyCard);
  index = 0;
  phase = 0;
  answerHistory = [];
  knownAnswers = 0;
  unknownAnswers = 0;
  unknown = [];
  renderStats();
  appEl.classList.remove("hidden");
  summaryEl.classList.add("hidden");
  summaryEl.hidden = true;
  renderDeckList();
  renderWordList();
  renderCard();
}

function startActiveDeck() {
  renderStudyDeckPicker();
  renderSessionSizeControls();
  applyStudyMode();
  applyAutoPlaySetting();
  applyTheme();
  const cards = studyDeckCards();
  const includeUnseen = ["unseen", "unseen-and-needs-practice"].includes(store.sessionMode);
  const includeNeedsPractice = ["needs-practice", "unseen-and-needs-practice"].includes(store.sessionMode);
  const eligibleCards = includeUnseen || includeNeedsPractice
    ? cards.filter((card) => (
      (includeUnseen && card.mastery === 0)
      || (includeNeedsPractice && (card.mastery === 1 || card.mastery === 2))
    ))
    : cards;
  const sessionSize = store.sessionMode === "count" ? store.sessionSize : 0;
  startSession(pickSessionCards(eligibleCards, sessionSize));
}

function goToPreviousCard() {
  const fromSummary = !summaryEl.hidden;
  if (index === 0) return;

  const previousIndex = index - 1;
  const previousCard = deck[previousIndex];
  const current = fromSummary ? null : currentCard();
  if (current && phase !== 0 && current.hanzi !== previousCard.hanzi) {
    undoCardRatings(current);
  }
  undoCardRatings(previousCard);

  updateSessionAnswerCounts();
  saveStore();
  renderStats();
  index = previousIndex;
  if (fromSummary) {
    appEl.classList.remove("hidden");
    summaryEl.classList.add("hidden");
    summaryEl.hidden = true;
  }
  renderCard();
}

function undoLastCardRating(card) {
  for (let i = answerHistory.length - 1; i >= 0; i -= 1) {
    const rating = answerHistory[i];
    if (rating.hanzi !== card.hanzi) continue;
    const progressUpdatedAt = Date.now();
    rating.sourceSnapshots.forEach((snapshot) => {
      const sourceDeck = store.decks.find((deckItem) => deckItem.id === snapshot.deckId);
      const stored = sourceDeck?.cards.find((item) => item.hanzi === rating.hanzi);
      if (stored) {
        Object.assign(stored, snapshot.values);
        stored.progressUpdatedAt = progressUpdatedAt;
      }
    });
    Object.assign(card, rating.studyCardSnapshot);
    card.progressUpdatedAt = progressUpdatedAt;
    answerHistory.splice(i, 1);
    return true;
  }
  return false;
}

function undoCardRatings(card) {
  while (undoLastCardRating(card)) {
    // Keep undoing ratings for this card in reverse order.
  }
}
