// =============================================================
//  PULSE 120'  –  THE TIMELINE
//  Keeps track of "now" in the match, plays it forward, and runs
//  the controls at the bottom of the page.
// =============================================================

// "Now" in the match, in seconds of play since kick-off. This is
// the same "t" every event in the data has, so "what has happened
// so far?" is simply: every event with e.t <= currentTime.
let currentTime = 0;

// How long the whole match is, in seconds (set in setupTimeline)
let matchLength = 0;

// Playing or paused? The page opens PAUSED at kick-off: press play
// (or drag the slider) when you're ready.
let playing = false;

// Playback speed: match seconds per real second.
// 1 = real time: the 141-minute final takes 141 minutes.
// 2 = double speed: it takes about 70 minutes.
// Must match the option marked "selected" in index.html.
let speed = 2;

// The HTML controls (found in setupTimeline)
let slider;
let playButton;

// The last whole second we updated the page for (see syncTimeline)
let lastShownSecond = -1;


// ---------- Football clock ----------
// The data's t runs straight through, but a football clock restarts
// at 45:00 after half-time, at 90:00 for extra time, and so on.
// Each period's clock starts at these minutes...
const PERIOD_START_MINUTE = [0, 45, 90, 105];
// ...and is "supposed" to end at these. Anything later is stoppage
// time, written as 45+3'.
const PERIOD_END_MINUTE = [45, 90, 105, 120];
const PERIOD_NAMES = ["1st half", "2nd half", "Extra time 1", "Extra time 2"];

// Which period (0, 1, 2 or 3) is time t in?
function periodAt(t) {
  const periods = matchData.periods;
  // Go backwards: the first period that started at or before t
  for (let i = periods.length - 1; i >= 0; i--) {
    if (t >= periods[i].start) return i;
  }
  return 0;
}

// Time t as a football minute: "23'", "45+3'"...
function matchMinute(t) {
  const i = periodAt(t);
  const secondsIntoPeriod = t - matchData.periods[i].start;
  // In football, 0:00–0:59 is the "1st minute", so we add 1
  const minute = PERIOD_START_MINUTE[i] + Math.floor(secondsIntoPeriod / 60) + 1;

  const end = PERIOD_END_MINUTE[i];
  if (minute > end) return end + "+" + (minute - end) + "'";
  return minute + "'";
}


// ---------- Setting up the controls ----------
function setupTimeline(data) {
  // The match ends where the last period ends
  const last = data.periods[data.periods.length - 1];
  matchLength = last.start + last.duration;

  // The slider: an <input type="range"> from 0 to the match length.
  // "input" fires continuously while you drag it.
  slider = document.getElementById("time-slider");
  slider.max = matchLength;
  slider.addEventListener("input", () => {
    currentTime = Number(slider.value); // the value comes as text
    syncTimeline();
  });

  // While you hold the knob, pause, so playback doesn't fight your
  // mouse. When you let go, carry on if it was playing before,
  // like a video player does.
  let wasPlaying = false;
  slider.addEventListener("pointerdown", () => {
    wasPlaying = playing;
    setPlaying(false);
  });
  slider.addEventListener("pointerup", () => {
    if (wasPlaying) setPlaying(true);
  });

  playButton = document.getElementById("play-button");
  playButton.addEventListener("click", () => {
    // Pressing play at the very end starts again from kick-off
    if (!playing && currentTime >= matchLength) currentTime = 0;
    setPlaying(!playing);
  });

  const speedMenu = document.getElementById("speed");
  // Start with whatever the menu shows (some browsers remember the
  // last choice after a reload), then follow every change.
  speed = Number(speedMenu.value);
  speedMenu.addEventListener("change", () => {
    speed = Number(speedMenu.value);
  });

  buildPeriods(data);
  buildGoalDots(data);
  setPlaying(false); // start paused (shows the play icon)
  syncTimeline();
}

function setPlaying(state) {
  playing = state;
  // The CSS shows the pause icon when the button has class "playing"
  playButton.classList.toggle("playing", playing);
  playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
}

// Turn a time into a position along the track, as a percentage
function percentOf(t) {
  return (t / matchLength) * 100 + "%";
}

// The four periods under the track: one block each, as wide as the
// period is long, with its name in it.
function buildPeriods(data) {
  const box = document.getElementById("timeline-periods");
  data.periods.forEach((p, i) => {
    const block = document.createElement("div");
    block.className = "period label";
    block.style.left = percentOf(p.start);
    block.style.width = percentOf(p.duration);
    block.textContent = PERIOD_NAMES[i];
    box.appendChild(block);
  });
}

// A dot above the track for every goal. Hover for who and when,
// click to jump there.
function buildGoalDots(data) {
  const box = document.getElementById("timeline-goals");

  for (const m of data.markers) {
    if (m.kind !== "goal") continue;

    const scorer = data.players.find((p) => p.id === m.player);
    const side = m.team === HOME_TEAM ? "home" : "away";

    const dot = document.createElement("button");
    dot.className = "goal-dot " + side;
    dot.style.left = percentOf(m.t);
    dot.title = matchMinute(m.t) + "  " + scorer.name + "  (" + m.team + ")";

    // Jump to just BEFORE the goal, so you see it happen
    dot.addEventListener("click", () => {
      currentTime = Math.max(0, m.t - 20);
      syncTimeline();
    });

    box.appendChild(dot);
  }

  // Cards: a small yellow or red card shape, same idea
  for (const m of data.markers) {
    if (m.kind !== "card") continue;

    const player = data.players.find((p) => p.id === m.player);
    const tick = document.createElement("button");
    tick.className = "card-tick " + (isRedCard(m) ? "red" : "yellow");
    tick.style.left = percentOf(m.t);
    tick.title = matchMinute(m.t) + "  " + m.card + "  " + player.name + "  (" + m.team + ")";

    tick.addEventListener("click", () => {
      currentTime = Math.max(0, m.t - 20);
      syncTimeline();
    });

    box.appendChild(tick);
  }
}


// ---------- Every frame ----------
// Called from draw() in sketch.js
function updateTimeline() {
  if (!playing) return;

  // deltaTime = milliseconds since the last frame (from p5).
  // We cap it at 0.1 s: if you switch browser tabs, the page pauses,
  // and the first frame back would otherwise jump a long way.
  const realSeconds = Math.min(deltaTime, 100) / 1000;
  currentTime += realSeconds * speed;

  // Stop at the final whistle
  if (currentTime >= matchLength) {
    currentTime = matchLength;
    setPlaying(false);
  }

  syncTimeline();
}

// Make the page match currentTime
function syncTimeline() {
  slider.value = currentTime;
  // The "played" part of the track is drawn by CSS from --progress
  slider.style.setProperty("--progress", percentOf(currentTime));

  // Recounting the stats 60 times a second would be wasted work, so
  // only update the page when we reach a new whole second.
  const second = Math.floor(currentTime);
  if (second !== lastShownSecond) {
    lastShownSecond = second;
    updateLiveInfo(currentTime); // in stats.js
  }
}
