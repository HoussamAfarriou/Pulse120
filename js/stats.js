// =============================================================
//  PULSE 120'  –  SCOREBOARD AND MATCH STATS
//  Counts things in the match data and writes them into the page.
//  Everything is counted UP TO the timeline's current moment, so
//  the numbers grow as the match plays.
// =============================================================

// Seconds without any recorded action before we show "Play stopped".
// In open play something is recorded every few seconds.
const STOPPAGE_GAP = 12;

// Things that never change: the team names
function fillMatchInfo(data) {
  setText("home-name", teams[0].name.toUpperCase());
  setText("away-name", teams[1].name.toUpperCase());
  fillScoreCrests();
}

// The crests beside the team names in the scoreboard. Same files as
// the team tabs: badgeVersion() picks the version the theme wants,
// and badgeMissing() tries .png, then gives up (both in teams.js).
// Called again when the theme changes.
function fillScoreCrests() {
  for (const team of teams) {
    const file = "assets/badges/" + team.name.toLowerCase() + badgeVersion() + ".svg";
    // alt = the team name, for screen readers
    document.getElementById(team.id + "-crest").innerHTML =
      `<img src="${file}" alt="${team.name}" onerror="badgeMissing(this)">`;
  }
}

// Everything that depends on the moment t (called by timeline.js)
function updateLiveInfo(t) {
  const data = matchData;
  const home = teams[0].name; // "Argentina"
  const away = teams[1].name; // "France"
  const fullTime = t >= matchLength;

  // ---------- Minute ----------
  setText("minute", fullTime ? "FT" : matchMinute(t));

  // ---------- Score ----------
  // Each goal marker carries the score AFTER that goal. So the score
  // now = the score of the latest goal so far (or 0–0 before any).
  let score = { [home]: 0, [away]: 0 };
  for (const m of data.markers) {
    if (m.kind === "goal" && m.t <= t) score = m.score;
  }
  setText("score", score[home] + " – " + score[away]);

  // Under each team name: its formation right now, like "4-3-3"
  // (formationAt is in js/lineups.js; it follows the formation changes)
  setText("home-formation", formationAt(home, t));
  setText("away-formation", formationAt(away, t));

  // Under the score: which period we're in, or at the end, the
  // penalty shootout result.
  if (fullTime) {
    const pens = (team) =>
      data.shootout.filter((s) => s.team === team && s.outcome === "Goal").length;
    setText("score-note", pens(home) + " – " + pens(away) + " on penalties");
  } else {
    setText("score-note", PERIOD_NAMES[periodAt(t)]);
  }

  // ---------- "Play stopped" ----------
  // StatsBomb only records actions with the ball. A long time since
  // the last one = the ball is dead (a penalty being set up, a goal
  // celebration, an injury...). Say so, so a quiet pitch doesn't look
  // like the page has frozen.
  const lastIndex = lastEventIndex(t); // in sketch.js
  const lastEvent = data.events[lastIndex];
  const stopped = !fullTime && lastEvent !== undefined && t - lastEvent.t > STOPPAGE_GAP;
  document.getElementById("play-status").hidden = !stopped;

  // ---------- Stats ----------
  // Only the events that have happened by now
  const soFar = data.events.filter((e) => e.t <= t);

  const count = (team, type) =>
    soFar.filter((e) => e.team === team && e.type === type).length;

  const actions = (team) => soFar.filter((e) => e.team === team).length;

  // xG: add up the chance of scoring of every shot.
  // reduce() walks through a list and builds ONE value from it,
  // here a running total that starts at 0.
  const xg = (team) =>
    soFar
      .filter((e) => e.team === team && e.type === "Shot")
      .reduce((total, shot) => total + shot.xg, 0);

  setStat("actions", actions(home), actions(away));
  setStat("shots", count(home, "Shot"), count(away, "Shot"));
  setStat("xg", xg(home), xg(away), 2); // 2 decimals, e.g. 1.21
  setStat("passes", count(home, "Pass"), count(away, "Pass"));
  setStat("fouls", count(home, "Foul Committed"), count(away, "Foul Committed"));

  // Cards are markers (not events): count each team's so far
  const cardsSoFar = data.markers.filter((m) => m.kind === "card" && m.t <= t);
  const yellows = (team) =>
    cardsSoFar.filter((m) => m.team === team && !isRedCard(m)).length;
  const reds = (team) =>
    cardsSoFar.filter((m) => m.team === team && isRedCard(m)).length;
  setStat("yellows", yellows(home), yellows(away));
  setStat("reds", reds(home), reds(away));

  // The player card's numbers follow the clock too (js/teams.js)
  updatePlayerCard();

  // Who's on the ball, and the latest pass / shot / goal
  updateBallCard(t);
}


// ---------- "On the ball" ----------
// Event types where the player HAS the ball. (Pressure, Duel, Block...
// are done TO the player on the ball, so they don't count.)
const ON_BALL_TYPES = new Set([
  "Pass", "Ball Receipt*", "Carry", "Dribble", "Shot", "Ball Recovery",
  "Interception", "Clearance", "Goal Keeper", "Miscontrol", "Shield", "Foul Won",
]);

// The latest event at or before t where someone had the ball.
// Walks backwards from the newest event (lastEventIndex, in sketch.js).
function onBallEvent(t) {
  for (let n = lastEventIndex(t); n >= 0; n--) {
    if (ON_BALL_TYPES.has(matchData.events[n].type)) return matchData.events[n];
  }
  return null;
}

// The position in the list of the latest pass or shot at or before t
function lastPassOrShotIndex(t) {
  for (let n = lastEventIndex(t); n >= 0; n--) {
    const type = matchData.events[n].type;
    if (type === "Pass" || type === "Shot") return n;
  }
  return -1;
}

// Who received a pass? The data has no "receiver" field, but the
// teammate who got it has a "Ball Receipt*" event just after the
// pass. We look up to 8 seconds ahead. Only receipts that have
// ALREADY happened at time t count: while the ball is still in the
// air, we don't show who gets it yet.
function passReceiver(passIndex, t) {
  const pass = matchData.events[passIndex];
  for (let n = passIndex + 1; n < matchData.events.length; n++) {
    const e = matchData.events[n];
    if (e.t > pass.t + 8 || e.t > t) break;
    if (e.type === "Ball Receipt*" && e.team === pass.team) return findPlayer(e.player);
  }
  return null;
}

// Remembers what the card shows, so it's only rebuilt when that
// changes (at 20× speed this runs 20 times a real second)
let ballCardKey = "";

// Make the card's header open and fold it. layers.ball = open; the
// ring on the pitch (drawBallRing in sketch.js) shows only when open.
// Adding/removing the "folded" class is all it takes: the CSS
// transitions do the smooth animation.
function setupBallCard() {
  const card = document.getElementById("ball-card");
  const showState = () => card.classList.toggle("folded", !layers.ball);
  document.getElementById("ball-toggle").addEventListener("click", () => {
    layers.ball = !layers.ball;
    showState();
  });
  showState(); // the start state
}

function updateBallCard(t) {
  const card = document.getElementById("ball-card");
  const content = document.getElementById("ball-content");
  const onBall = onBallEvent(t);
  const lastIndex = lastPassOrShotIndex(t);
  const player = onBall ? findPlayer(onBall.player) : null;

  // Before kick-off (or a player we can't find): a short message
  if (!player) {
    if (ballCardKey !== "empty") {
      ballCardKey = "empty";
      card.classList.remove("home", "away");
      content.innerHTML = `<div class="ball-empty">Waiting for kick-off</div>`;
    }
    return;
  }
  const teamName = onBall.team;

  // The latest pass or shot, as a title + a line of text
  let title = "";
  let text = "";
  let goal = false;
  if (lastIndex >= 0) {
    const e = matchData.events[lastIndex];
    const by = findPlayer(e.player) || { name: "?" };
    if (e.type === "Pass") {
      const to = passReceiver(lastIndex, t);
      title = "Last pass";
      if (to) {
        text = `${by.name} → ${to.name}`;
      } else if (e.outcome === "Complete") {
        text = `${by.name} → …`; // still in the air
      } else {
        text = `${by.name} · ${e.outcome.toLowerCase()}`; // e.g. "incomplete", "out"
      }
    } else {
      goal = e.outcome === "Goal";
      title = goal ? "Goal" : "Last shot";
      text = goal
        ? `${by.name} · xG ${e.xg.toFixed(2)}`
        : `${by.name} · ${e.outcome.toLowerCase()} · xG ${e.xg.toFixed(2)}`;
    }
  }

  // Nothing changed since last time? Then leave the card alone
  const key = player.id + "|" + title + "|" + text;
  if (key === ballCardKey) return;
  ballCardKey = key;

  // Team colour (line on top, dot in the header): swap just the team
  // class, so "folded" stays as it is
  card.classList.toggle("home", onBall.side === "home");
  card.classList.toggle("away", onBall.side === "away");
  content.innerHTML = `
    <div class="ball-player">
      ${playerIconHTML(player)}
      <div>
        <div class="ball-name">${player.name}</div>
        <div class="label">#${player.num} · ${teamName}</div>
      </div>
    </div>
    ${title ? `<div class="ball-last${goal ? " goal" : ""}">
      <span class="label">${title}</span>
      <span class="ball-text">${text}</span>
    </div>` : ""}
  `;
}

// Write text into the element with this id
function setText(id, text) {
  document.getElementById(id).textContent = text;
}

// Fill one stat row: both numbers, and the bar.
// The home part of the bar = home's share of the total.
function setStat(name, homeValue, awayValue, decimals = 0) {
  // toFixed(2) turns 3.2148 into "3.21"
  setText("home-" + name, homeValue.toFixed(decimals));
  setText("away-" + name, awayValue.toFixed(decimals));

  const total = homeValue + awayValue;
  const homeShare = total > 0 ? (homeValue / total) * 100 : 50;
  document.getElementById("bar-" + name).style.width = homeShare + "%";
}
