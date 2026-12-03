/* ==========================================================================
   Timed Typing Test App
   Implements all core & advanced requirements plus:
   - Presentation Topic #25: Data Visualization ("Mistake Map" bar chart)
   - Presentation Topic #30: The "Ghost" Typer (visual target WPM pace racer)
   ========================================================================== */

/* --------------------------------------------------------------------------
   1. DOM References & Configuration Constants
   -------------------------------------------------------------------------- */
const testWrapper = document.querySelector(".test-wrapper");
const testArea = document.querySelector("#test-area");
const originTextElement = document.querySelector("#origin-text p");
const resetButton = document.querySelector("#reset");
const theTimer = document.querySelector(".timer");

// Live performance metric elements
const wpmDisplay = document.querySelector("#wpm-display");
const errorDisplay = document.querySelector("#error-display");
const accuracyDisplay = document.querySelector("#accuracy-display");

// Topic #30: Ghost Typer DOM elements
const ghostToggle = document.querySelector("#ghost-toggle");
const ghostWpmInput = document.querySelector("#ghost-wpm");
const ghostWpmValue = document.querySelector("#ghost-wpm-value");
const ghostStatus = document.querySelector("#ghost-status");
const ghostTrackRow = document.querySelector("#ghost-track-row");
const userProgressFill = document.querySelector("#user-progress-fill");
const userProgressPct = document.querySelector("#user-progress-pct");
const ghostProgressFill = document.querySelector("#ghost-progress-fill");
const ghostProgressPct = document.querySelector("#ghost-progress-pct");

// High Scores & Topic #25 Mistake Map DOM elements
const highScoresList = document.querySelector("#high-scores-list");
const clearScoresBtn = document.querySelector("#clear-scores");
const mistakeChart = document.querySelector("#mistake-chart");
const mistakeScopeSessionBtn = document.querySelector("#mistake-scope-session");
const mistakeScopeAllBtn = document.querySelector("#mistake-scope-all");
const clearMistakesBtn = document.querySelector("#clear-mistakes");

// LocalStorage keys for persisting top 3 scores and all-time mistake frequencies
const STORAGE_KEYS = {
    HIGH_SCORES: "typingTestTopScores",
    ALL_TIME_MISTAKES: "typingTestMistakeMap"
};

// Visual State Machine border colors for .test-wrapper
const BORDER_COLORS = {
    DEFAULT: "grey",
    MATCHING: "#65CCf3", // Blue: typing accurately so far
    ERROR: "#E95D0F",    // Orange/Red: typo detected
    COMPLETE: "#429890"  // Green: exact match completed
};

// Pool of paragraphs for Content Randomization (standard ASCII punctuation for clean typing)
const PARAGRAPHS = [
    "The quick brown fox jumps over the lazy dog while practicing steady rhythm and clean accuracy on every keystroke.",
    "JavaScript powers interactive web applications by responding to user input, updating the DOM, and storing progress in the browser.",
    "Consistent typing speed comes from looking ahead at the next word instead of staring down at your hands on the keyboard.",
    "Good software engineers write clear comments, break complex logic into small functions, and test edge cases before shipping code.",
    "Early morning rain tapped gently against the window as the programmer refactored an old module into clean, readable functions.",
    "Every accurate keystroke builds muscle memory, and slowing down slightly to fix mistakes early often produces a faster final time.",
    "Modern browsers provide local storage, flexible grid layouts, and precise timing APIs that make lightweight utilities fast and reliable.",
    "Practice for five minutes a day with challenging punctuation, capital letters, and varied word lengths to boost your confidence."
];

/* --------------------------------------------------------------------------
   2. Application State
   -------------------------------------------------------------------------- */
let currentOriginText = "";
let lastParagraphIndex = -1;

let interval = null;
let timerRunning = false;
let testCompleted = false;
let startTime = 0;
let elapsedMs = 0;

// Typing accuracy & error tracking state
let errorCount = 0;
let totalTypedChars = 0;
let previousInput = "";

// Topic #25: Mistake Map frequency dictionaries (expectedChar -> miss count)
let sessionMistakes = {};
let allTimeMistakes = loadAllTimeMistakes();
let mistakeScope = "session"; // "session" or "all"

// Topic #30: Ghost Typer configuration state
let ghostEnabled = true;
let ghostTargetWpm = Number(ghostWpmInput.value) || 45;
let ghostFinished = false;

/* --------------------------------------------------------------------------
   3. Timer Formatting & Precision Helpers
   -------------------------------------------------------------------------- */

// Add leading zero to numbers 9 or below so single digits render as "00"-"09"
function leadingZero(time) {
    return time <= 9 ? "0" + time : String(time);
}

// Convert elapsed milliseconds into a standard "MM:SS:HH" (hundredths) clock string
function formatTime(ms) {
    const totalHundredths = Math.floor(ms / 10);
    const minutes = Math.floor(totalHundredths / 6000);
    const seconds = Math.floor((totalHundredths % 6000) / 100);
    const hundredths = totalHundredths % 100;

    return leadingZero(minutes) + ":" + leadingZero(seconds) + ":" + leadingZero(hundredths);
}

// Run a standard minute/second/hundredths timer using Date.now() to prevent drift
function runTimer() {
    elapsedMs = Date.now() - startTime;
    theTimer.textContent = formatTime(elapsedMs);

    // Keep live WPM and the Ghost Typer synchronized with the clock tick
    updateMetricsDisplay(testArea.value.length);
    updateGhost(elapsedMs);
}

// Start the timer only if it is not already running (prevents interval stacking)
function startTimer() {
    if (!timerRunning && !testCompleted) {
        timerRunning = true;
        startTime = Date.now();
        interval = setInterval(runTimer, 10);
    }
}

/* --------------------------------------------------------------------------
   4. Live Performance Metrics (WPM & Accuracy)
   -------------------------------------------------------------------------- */

// Standard WPM formula: (Total Characters / 5) / (Total Seconds / 60)
function calculateWPM(charCount, ms) {
    const totalSeconds = ms / 1000;
    if (totalSeconds <= 0 || charCount <= 0) {
        return 0;
    }
    const words = charCount / 5;
    const minutes = totalSeconds / 60;
    return Math.round(words / minutes);
}

// Refresh WPM, Errors, and Accuracy tiles in the UI
function updateMetricsDisplay(charCount) {
    wpmDisplay.textContent = String(calculateWPM(charCount, elapsedMs));
    errorDisplay.textContent = String(errorCount);

    if (totalTypedChars === 0) {
        accuracyDisplay.textContent = "100%";
    } else {
        const correctKeystrokes = Math.max(0, totalTypedChars - errorCount);
        const accuracy = Math.round((correctKeystrokes / totalTypedChars) * 100);
        accuracyDisplay.textContent = accuracy + "%";
    }
}

/* --------------------------------------------------------------------------
   5. Topic #25: Data Visualization ("Mistake Map")
   -------------------------------------------------------------------------- */

// Safely load persisted all-time character mistake counts from localStorage
function loadAllTimeMistakes() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.ALL_TIME_MISTAKES);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        return {};
    }
}

// Persist all-time mistake counts so the Mistake Map survives page refreshes
function saveAllTimeMistakes() {
    try {
        localStorage.setItem(STORAGE_KEYS.ALL_TIME_MISTAKES, JSON.stringify(allTimeMistakes));
    } catch (error) {
        // Ignore storage quota/privacy mode errors gracefully
    }
}

// Record which expected character the user missed in both session and all-time maps
function recordMistake(expectedChar) {
    sessionMistakes[expectedChar] = (sessionMistakes[expectedChar] || 0) + 1;
    allTimeMistakes[expectedChar] = (allTimeMistakes[expectedChar] || 0) + 1;
    saveAllTimeMistakes();
    renderMistakeChart();
}

// Convert whitespace/special keys into readable keycap labels for the chart
function formatKeyLabel(char) {
    if (char === " ") {
        return "Space";
    }
    if (char === "\n") {
        return "Enter";
    }
    if (char === "EXTRA") {
        return "Extra";
    }
    return char;
}

// Choose a heat color for each bar based on how close it is to the worst mistake
function getMistakeHeatColor(ratio) {
    if (ratio >= 0.75) {
        return "#d63638"; // High frequency: crimson
    }
    if (ratio >= 0.4) {
        return "#E95D0F"; // Medium frequency: orange
    }
    return "#f0a500";     // Low frequency: amber
}

// Render the horizontal Mistake Map bar chart sorted by most frequently missed keys
function renderMistakeChart() {
    const sourceMap = mistakeScope === "session" ? sessionMistakes : allTimeMistakes;
    const entries = Object.entries(sourceMap)
        .filter((entry) => entry[1] > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

    mistakeChart.innerHTML = "";

    if (entries.length === 0) {
        const emptyMsg = document.createElement("p");
        emptyMsg.className = "empty-state";
        emptyMsg.textContent = mistakeScope === "session"
            ? "No mistakes yet this test. Keep typing cleanly!"
            : "No all-time mistakes recorded yet.";
        mistakeChart.appendChild(emptyMsg);
        return;
    }

    const maxCount = entries[0][1];

    entries.forEach(([char, count]) => {
        const row = document.createElement("div");
        row.className = "mistake-row";

        const keyCap = document.createElement("span");
        keyCap.className = "mistake-key";
        keyCap.textContent = formatKeyLabel(char);
        keyCap.title = "Expected character: " + formatKeyLabel(char);

        const barTrack = document.createElement("div");
        barTrack.className = "mistake-bar-track";

        const barFill = document.createElement("div");
        barFill.className = "mistake-bar-fill";
        const ratio = count / maxCount;
        barFill.style.width = Math.max(10, Math.round(ratio * 100)) + "%";
        barFill.style.backgroundColor = getMistakeHeatColor(ratio);

        const countLabel = document.createElement("span");
        countLabel.className = "mistake-count";
        countLabel.textContent = String(count);

        barTrack.appendChild(barFill);
        row.appendChild(keyCap);
        row.appendChild(barTrack);
        row.appendChild(countLabel);
        mistakeChart.appendChild(row);
    });
}

/* --------------------------------------------------------------------------
   6. Topic #30: The "Ghost" Typer (Target WPM Pace Racer)
   -------------------------------------------------------------------------- */

// Calculate how many characters the Ghost should have typed at `ms` milliseconds
// Using standard 5 characters per word: charsPerSec = (targetWPM * 5) / 60
function getGhostCharIndex(ms) {
    if (!ghostEnabled || ms <= 0 || currentOriginText.length === 0) {
        return 0;
    }
    const charsPerSecond = (ghostTargetWpm * 5) / 60;
    const rawIndex = Math.floor((ms / 1000) * charsPerSecond);
    return Math.min(currentOriginText.length, rawIndex);
}

// Count how many leading characters the user currently matches in order
function getMatchedPrefixLength(textEntered) {
    let matched = 0;
    const limit = Math.min(textEntered.length, currentOriginText.length);
    while (matched < limit && textEntered[matched] === currentOriginText[matched]) {
        matched += 1;
    }
    return matched;
}

// Safely highlight the Ghost's current position directly inside #origin-text p
// Uses DOM textContent nodes so originTextElement.textContent stays exact
function renderOriginTextWithGhost(ghostIndex) {
    if (!ghostEnabled || (!timerRunning && !testCompleted) || ghostIndex <= 0) {
        originTextElement.textContent = currentOriginText;
        return;
    }

    originTextElement.innerHTML = "";

    // 1) Characters the Ghost has already passed
    if (ghostIndex > 0) {
        const passedSpan = document.createElement("span");
        passedSpan.className = "ghost-passed";
        passedSpan.textContent = currentOriginText.slice(0, ghostIndex);
        originTextElement.appendChild(passedSpan);
    }

    // 2) The exact character the Ghost is currently typing
    if (ghostIndex < currentOriginText.length) {
        const cursorSpan = document.createElement("span");
        cursorSpan.className = "ghost-cursor";
        cursorSpan.textContent = currentOriginText.slice(ghostIndex, ghostIndex + 1);
        originTextElement.appendChild(cursorSpan);

        // 3) Remaining untyped origin text ahead of the Ghost
        if (ghostIndex + 1 < currentOriginText.length) {
            const remainingText = document.createTextNode(currentOriginText.slice(ghostIndex + 1));
            originTextElement.appendChild(remainingText);
        }
    }
}

// Update the Ghost progress bar, user progress bar, origin cursor, and race badge
function updateGhost(ms) {
    const totalLength = currentOriginText.length || 1;
    const matchedChars = getMatchedPrefixLength(testArea.value);
    const userPct = Math.min(100, Math.round((matchedChars / totalLength) * 100));

    userProgressFill.style.width = userPct + "%";
    userProgressPct.textContent = userPct + "%";

    if (!ghostEnabled) {
        ghostTrackRow.classList.add("is-hidden");
        ghostStatus.className = "ghost-status disabled";
        ghostStatus.textContent = "Ghost off";
        renderOriginTextWithGhost(0);
        return;
    }

    ghostTrackRow.classList.remove("is-hidden");

    const ghostIndex = getGhostCharIndex(ms);
    const ghostPct = Math.min(100, Math.round((ghostIndex / totalLength) * 100));

    if (ghostIndex >= currentOriginText.length && !testCompleted) {
        ghostFinished = true;
    }

    ghostProgressFill.style.width = ghostPct + "%";
    ghostProgressPct.textContent = ghostPct + "%";
    renderOriginTextWithGhost(ghostIndex);

    // Update the live race status badge
    if (testCompleted) {
        if (!ghostFinished && ghostIndex < currentOriginText.length) {
            ghostStatus.className = "ghost-status won";
            ghostStatus.textContent = "You beat the Ghost!";
        } else {
            ghostStatus.className = "ghost-status lost";
            ghostStatus.textContent = "Ghost finished first!";
        }
        return;
    }

    if (!timerRunning) {
        ghostStatus.className = "ghost-status";
        ghostStatus.textContent = "Ready to race";
        return;
    }

    if (ghostIndex >= currentOriginText.length) {
        ghostStatus.className = "ghost-status behind";
        ghostStatus.textContent = "Ghost finished! Keep going!";
        return;
    }

    const diff = matchedChars - ghostIndex;
    if (diff > 0) {
        ghostStatus.className = "ghost-status ahead";
        ghostStatus.textContent = "Ahead by +" + diff + " chars";
    } else if (diff < 0) {
        ghostStatus.className = "ghost-status behind";
        ghostStatus.textContent = "Behind by " + Math.abs(diff) + " chars";
    } else {
        ghostStatus.className = "ghost-status";
        ghostStatus.textContent = "Neck and neck!";
    }
}

/* --------------------------------------------------------------------------
   7. Local Storage High Scores (Top 3 Fastest Times)
   -------------------------------------------------------------------------- */

// Retrieve and parse saved scores from localStorage
function loadHighScores() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.HIGH_SCORES);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

// Save a new score, sort numerically by fastest timeMs, keep only Top 3
function saveHighScore(entry) {
    const scores = loadHighScores();
    scores.push(entry);

    // Numerical sort ascending: lowest elapsed milliseconds ranks #1
    scores.sort((a, b) => a.timeMs - b.timeMs);

    const topThree = scores.slice(0, 3);
    try {
        localStorage.setItem(STORAGE_KEYS.HIGH_SCORES, JSON.stringify(topThree));
    } catch (error) {
        // Ignore storage quota/privacy mode errors gracefully
    }
    renderHighScores();
}

// Dynamically build <li> items for the Top 3 Fastest Scores panel
function renderHighScores() {
    const scores = loadHighScores();
    highScoresList.innerHTML = "";

    if (scores.length === 0) {
        const emptyItem = document.createElement("li");
        emptyItem.className = "empty-state";
        emptyItem.textContent = "Complete a test to record your fastest times.";
        highScoresList.appendChild(emptyItem);
        return;
    }

    scores.forEach((score, index) => {
        const li = document.createElement("li");
        li.className = "score-item";

        const rankSpan = document.createElement("span");
        rankSpan.className = "score-rank";
        rankSpan.textContent = "#" + (index + 1);

        const timeSpan = document.createElement("span");
        timeSpan.className = "score-time";
        timeSpan.textContent = score.formattedTime;

        const metaSpan = document.createElement("span");
        metaSpan.className = "score-meta";
        metaSpan.textContent = score.wpm + " WPM · " + score.errors + " err";

        li.appendChild(rankSpan);
        li.appendChild(timeSpan);
        li.appendChild(metaSpan);
        highScoresList.appendChild(li);
    });
}

/* --------------------------------------------------------------------------
   8. Core Input Matching & Visual State Machine
   -------------------------------------------------------------------------- */

// Match the text entered with the provided origin text on every input event
function spellCheck() {
    if (testCompleted) {
        return;
    }

    const textEntered = testArea.value;

    // Start the timer on the very first character typed
    if (!timerRunning && textEntered.length > 0) {
        startTimer();
    }

    // Backspace-safe error tracking: only inspect newly added characters
    if (textEntered.length > previousInput.length) {
        for (let i = previousInput.length; i < textEntered.length; i++) {
            totalTypedChars += 1;
            const expectedChar = i < currentOriginText.length ? currentOriginText[i] : "EXTRA";

            if (i >= currentOriginText.length || textEntered[i] !== expectedChar) {
                errorCount += 1;
                recordMistake(expectedChar);
            }
        }
    }
    previousInput = textEntered;

    // Exact substring comparison against the origin text
    const originTextMatch = currentOriginText.substring(0, textEntered.length);

    if (textEntered === currentOriginText) {
        // Completion trigger: exact full-string match stops the clock
        clearInterval(interval);
        interval = null;

        elapsedMs = timerRunning ? Date.now() - startTime : 0;
        timerRunning = false;
        testCompleted = true;
        testArea.readOnly = true;

        const finalTime = formatTime(elapsedMs);
        const finalWpm = calculateWPM(currentOriginText.length, elapsedMs);

        theTimer.textContent = finalTime;
        testWrapper.style.borderColor = BORDER_COLORS.COMPLETE;

        saveHighScore({
            timeMs: elapsedMs,
            formattedTime: finalTime,
            wpm: finalWpm,
            errors: errorCount,
            date: new Date().toLocaleDateString()
        });
    } else if (textEntered.length === 0) {
        // User cleared the textarea back to empty
        testWrapper.style.borderColor = BORDER_COLORS.DEFAULT;
    } else if (textEntered === originTextMatch) {
        // Typing accurately so far -> Blue border
        testWrapper.style.borderColor = BORDER_COLORS.MATCHING;
    } else {
        // Mismatch detected -> Orange/Red border
        testWrapper.style.borderColor = BORDER_COLORS.ERROR;
    }

    updateMetricsDisplay(textEntered.length);
    updateGhost(timerRunning || testCompleted ? elapsedMs : 0);
}

/* --------------------------------------------------------------------------
   9. Content Randomization & Reset Lifecycle
   -------------------------------------------------------------------------- */

// Pick a random paragraph from PARAGRAPHS without repeating the current one
function pickRandomParagraph() {
    let nextIndex = Math.floor(Math.random() * PARAGRAPHS.length);
    if (PARAGRAPHS.length > 1 && nextIndex === lastParagraphIndex) {
        nextIndex = (nextIndex + 1) % PARAGRAPHS.length;
    }
    lastParagraphIndex = nextIndex;
    currentOriginText = PARAGRAPHS[nextIndex];
    originTextElement.textContent = currentOriginText;
}

// Reset everything: interval, timers, text, visual border, metrics, and Ghost
function reset() {
    clearInterval(interval);
    interval = null;

    timerRunning = false;
    testCompleted = false;
    startTime = 0;
    elapsedMs = 0;
    errorCount = 0;
    totalTypedChars = 0;
    previousInput = "";
    sessionMistakes = {};
    ghostFinished = false;

    testArea.value = "";
    testArea.readOnly = false;
    theTimer.textContent = "00:00:00";
    testWrapper.style.borderColor = BORDER_COLORS.DEFAULT;

    pickRandomParagraph();
    updateMetricsDisplay(0);
    updateGhost(0);
    renderMistakeChart();

    // Focus the textarea immediately so the user can start typing right away
    testArea.focus();
}

/* --------------------------------------------------------------------------
   10. Event Listeners & Initial Setup
   -------------------------------------------------------------------------- */

// Primary typing listener: "input" handles typing, backspace, and IME cleanly
testArea.addEventListener("input", spellCheck);

// Reset button click handler
resetButton.addEventListener("click", reset);

// Topic #30 Ghost Typer controls
ghostToggle.addEventListener("change", () => {
    ghostEnabled = ghostToggle.checked;
    updateGhost(timerRunning || testCompleted ? elapsedMs : 0);
});

ghostWpmInput.addEventListener("input", () => {
    ghostTargetWpm = Number(ghostWpmInput.value);
    ghostWpmValue.textContent = ghostTargetWpm + " WPM";
    updateGhost(timerRunning || testCompleted ? elapsedMs : 0);
});

// Clear saved Top 3 High Scores
clearScoresBtn.addEventListener("click", () => {
    try {
        localStorage.removeItem(STORAGE_KEYS.HIGH_SCORES);
    } catch (error) {
        // Ignore storage errors gracefully
    }
    renderHighScores();
});

// Topic #25 Mistake Map scope toggles ("This Test" vs "All-Time") & reset
mistakeScopeSessionBtn.addEventListener("click", () => {
    mistakeScope = "session";
    mistakeScopeSessionBtn.classList.add("active");
    mistakeScopeAllBtn.classList.remove("active");
    renderMistakeChart();
});

mistakeScopeAllBtn.addEventListener("click", () => {
    mistakeScope = "all";
    mistakeScopeAllBtn.classList.add("active");
    mistakeScopeSessionBtn.classList.remove("active");
    renderMistakeChart();
});

clearMistakesBtn.addEventListener("click", () => {
    if (mistakeScope === "session") {
        sessionMistakes = {};
    } else {
        allTimeMistakes = {};
        saveAllTimeMistakes();
    }
    renderMistakeChart();
});

// Initialize the application on page load
pickRandomParagraph();
renderHighScores();
renderMistakeChart();
updateMetricsDisplay(0);
updateGhost(0);
testArea.focus();
