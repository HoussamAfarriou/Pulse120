// =============================================================
//  PULSE 120'  –  TEAMS AND PLAYERS
//  Builds both squads from the match data, and the left panel
//  where you pick which players to show on the pitch.
//  Loaded BEFORE sketch.js, so sketch.js can use everything here.
// =============================================================

// "Argentina v France": Argentina is named first, so we treat it as
// the home team. Home attacks left → right on our pitch.
const HOME_TEAM = "Argentina";

// Filled in by buildTeams(): [home team, away team]
let teams = [];

// A Set is a list where each thing can only be in once: perfect for
// "which players are switched on". Holds player ids.
const selectedPlayers = new Set();

// Which team's players the panel is listing right now
let shownTeam = "home";

// Which teams' data is drawn on the pitch: both at the start
const highlightedTeams = new Set(["home", "away"]);


// ---------- What's shown on the pitch? ----------
// ONE place that decides, so the hills, shots, cards and player
// markers always agree. Rules:
//   1. Only events of a highlighted team.
//   2. If you've picked players IN those teams, only theirs.
// (A player picked in a team you then hide doesn't count, otherwise
// hiding Argentina with Messi picked would leave France empty.)
//
// It returns a FUNCTION. The slow part (finding which picked players
// count) runs once; the returned function then answers "show this
// one?" quickly for each of the 4,334 events. A function that
// remembers values from where it was made is called a "closure".
function showFilter() {
  const picked = new Set();
  for (const team of teams) {
    if (!highlightedTeams.has(team.id)) continue;
    for (const p of team.players) {
      if (selectedPlayers.has(p.id)) picked.add(p.id);
    }
  }
  return (side, playerId) =>
    highlightedTeams.has(side) && (picked.size === 0 || picked.has(playerId));
}


// ---------- Turning the data into teams ----------
function buildTeams(data) {
  // Make sure the events are in time order (the Lines view and the
  // "Play stopped" label search through them assuming this)
  data.events.sort((a, b) => a.t - b.t);

  // The other team is whichever name in data.teams isn't HOME_TEAM
  const awayName = data.teams.find((name) => name !== HOME_TEAM);

  // Who came off the bench, and when? The substitution markers say:
  // "playerIn" came on at "clock". A Map stores pairs: id → clock.
  const cameOn = new Map();
  for (const m of data.markers) {
    if (m.kind === "substitution") cameOn.set(m.playerIn, m.clock);
  }

  teams = [
    makeTeam("home", HOME_TEAM, data, cameOn),
    makeTeam("away", awayName, data, cameOn),
  ];

  // Give every event its side ("home"/"away") and its position on
  // OUR pitch (px, py), mirrored for the away team. Done once here,
  // so drawing code never has to work it out again.
  for (const e of data.events) {
    e.side = e.team === HOME_TEAM ? "home" : "away";
    const onPitch = toPitch(e.side, e.x, e.y);
    e.px = onPitch.x;
    e.py = onPitch.y;

    // Passes, carries and shots also have an END point (where the
    // ball went). Mirror that too, as pex / pey.
    if (e.endX !== undefined) {
      const end = toPitch(e.side, e.endX, e.endY);
      e.pex = end.x;
      e.pey = end.y;
    }
  }

  // CARDS have a time and a player, but no position. Most are given
  // for a foul, so we look for that player's foul just before the
  // card (up to 2 minutes earlier) and put the card where it was.
  // No foul found (e.g. a booking on the bench) = no px/py, so it
  // won't be drawn on the pitch, but it still counts.
  for (const m of data.markers) {
    if (m.kind !== "card") continue;
    m.side = m.team === HOME_TEAM ? "home" : "away";

    const fouls = data.events.filter(
      (e) =>
        e.type === "Foul Committed" &&
        e.player === m.player &&
        e.t <= m.t + 5 &&
        e.t >= m.t - 120
    );
    const foul = fouls[fouls.length - 1]; // the latest one
    if (foul) {
      m.px = foul.px;
      m.py = foul.py;
    }
  }
}

function makeTeam(id, name, data, cameOn) {
  const players = [];

  for (const p of data.players) {
    if (p.team !== name) continue; // not in this team

    // All of this player's events (filter = keep only the matches)
    const events = data.events.filter((e) => e.player === p.id);

    // No events = an unused substitute: leave them out of the list
    if (events.length === 0) continue;

    // AVERAGE POSITION: add up every event's x (and y), then divide
    // by how many there are. That's roughly where they played.
    let sumX = 0;
    let sumY = 0;
    for (const e of events) {
      sumX += e.x;
      sumY += e.y;
    }
    const avgX = sumX / events.length;
    const avgY = sumY / events.length;

    // In the data, EVERY team attacks towards +x. To show both teams
    // on one pitch, the away team is mirrored, so it attacks the
    // other way: x → 105 - x and y → 68 - y.
    const onPitch = toPitch(id, avgX, avgY);

    players.push({
      id: p.id,
      name: p.name,
      num: p.number,
      team: id, // "home" or "away"
      actions: events.length,
      cameOn: cameOn.get(p.id), // undefined if they started
      rawX: avgX, // unmirrored, used for sorting below
      x: onPitch.x,
      y: onPitch.y,
    });
  }

  // Sort from goalkeeper to forwards: by how far up the pitch they
  // played on average (small x = near their own goal).
  // sort() compares two players at a time: a negative answer puts
  // a first, a positive answer puts b first.
  players.sort((a, b) => a.rawX - b.rawX);

  return {
    id: id,
    name: name,
    initials: name.slice(0, 3).toUpperCase(), // "Argentina" → "ARG"
    players: players,
  };
}

// Position from the data → position on OUR pitch:
//   1. fix the scale so the data lines up with our pitch markings
//   2. flip the away team (see above)
function toPitch(teamId, x, y) {
  return mirrorForTeam(teamId, standardiseX(x), standardiseY(y));
}

// Flip the away team so they attack the other way. For positions that
// are ALREADY in our pitch's metres (like the formation spots).
function mirrorForTeam(teamId, x, y) {
  if (teamId === "away") {
    return { x: PITCH_LENGTH - x, y: PITCH_WIDTH - y };
  }
  return { x: x, y: y };
}


// ---------- Lining the data up with our pitch markings ----------
// StatsBomb records positions on a 120 × 80 grid whose markings are
// in YARDS (an 18-yard box, a spot 12 yards out...). The data file
// turned that into metres with ONE multiplication (× 105/120 and
// × 68/80). That squashes the markings: a penalty lands 10.5 m out
// instead of 11 m, the box edge at 15.75 m instead of 16.5 m.
//
// The fix: convert in SECTIONS. We list where each marking is in
// StatsBomb's grid and where WE draw it (from the pitch constants in
// sketch.js), and scale each section between two markings on its
// own. Something on StatsBomb's box line lands exactly on our box
// line; something halfway between two markings stays halfway.
// (Plotting libraries call this "standardising" a pitch.)

// Along the pitch (x): goal line, six-yard box, penalty spot, box
// edge, centre circle, halfway line, and the same at the other end
const SB_X = [0, 6, 12, 18, 50, 60, 70, 102, 108, 114, 120];
function ourX() {
  const L = PITCH_LENGTH;
  const half = L / 2;
  return [
    0, SIX_DEPTH, SPOT_DIST, PENALTY_DEPTH,
    half - CIRCLE_RADIUS, half, half + CIRCLE_RADIUS,
    L - PENALTY_DEPTH, L - SPOT_DIST, L - SIX_DEPTH, L,
  ];
}

// Across the pitch (y): touchline, box side, six-yard box side
// (= centre circle's edge, both 10 units from the middle in
// StatsBomb), goal post, middle, and the same on the other side
const SB_Y = [0, 18, 30, 36, 40, 44, 50, 62, 80];
function ourY() {
  const W = PITCH_WIDTH;
  const mid = W / 2;
  return [
    0, mid - PENALTY_WIDTH / 2, mid - SIX_WIDTH / 2, mid - GOAL_WIDTH / 2,
    mid,
    mid + GOAL_WIDTH / 2, mid + SIX_WIDTH / 2, mid + PENALTY_WIDTH / 2, W,
  ];
}

// The file's metres → StatsBomb units (undo its one multiplication)
// → our pitch, section by section
function standardiseX(x) {
  return mapSections(x * 120 / PITCH_LENGTH, SB_X, ourX());
}
function standardiseY(y) {
  return mapSections(y * 80 / PITCH_WIDTH, SB_Y, ourY());
}

// Find which section the value is in, then map() it from that
// StatsBomb section onto the same section of our pitch.
// E.g. StatsBomb x = 15 is halfway between 12 (spot) and 18 (box
// edge), so it lands halfway between 11 m and 16.5 m: 13.75 m.
function mapSections(value, from, to) {
  for (let n = 0; n < from.length - 1; n++) {
    if (value <= from[n + 1]) {
      return map(value, from[n], from[n + 1], to[n], to[n + 1]);
    }
  }
  return to[to.length - 1]; // past the far end (shouldn't happen)
}


// ---------- Building the panel ----------
// JavaScript creates the HTML for every player from the data above.

function setupTeamsPanel() {
  buildTeamTabs();
  buildPlayerList();

  document.getElementById("select-all").addEventListener("click", () => {
    for (const p of currentTeam().players) selectedPlayers.add(p.id);
    buildPlayerList();
  });

  document.getElementById("select-none").addEventListener("click", () => {
    for (const p of currentTeam().players) selectedPlayers.delete(p.id);
    // If the card showed someone from this team, they're off now
    if (cardPlayer && cardPlayer.team === shownTeam) cardPlayer = null;
    buildPlayerList();
    updatePlayerCard();
  });
}

// Find a player (from either team) by their StatsBomb id
function findPlayer(id) {
  for (const team of teams) {
    const player = team.players.find((p) => p.id === id);
    if (player) return player;
  }
  return null;
}

// Find the team object whose id matches shownTeam
function currentTeam() {
  return teams.find((t) => t.id === shownTeam);
}

// The two team buttons with their crests
function buildTeamTabs() {
  const box = document.getElementById("team-tabs");
  box.innerHTML = ""; // empty it, then fill it again

  for (const team of teams) {
    const tab = document.createElement("button");
    tab.className = "team-tab " + team.id;
    // Highlighted = its data is on the pitch. Not highlighted = dimmed.
    if (highlightedTeams.has(team.id)) tab.classList.add("active");
    else tab.classList.add("dimmed");

    // Template string (backticks): ${...} drops a value into the text
    // The badge image sits ON TOP of the initials. We try the SVG
    // first; if it's missing, badgeMissing() tries the PNG; if that's
    // missing too, the image is removed and the initials show.
    const badgeFile = "assets/badges/" + team.name.toLowerCase() + badgeVersion() + ".svg";
    tab.innerHTML = `
      <span class="crest">
        ${team.initials}
        <img src="${badgeFile}" alt="" onerror="badgeMissing(this)">
      </span>
      <span class="team-tab-name">${team.name}</span>
    `;

    tab.addEventListener("click", () => {
      const other = team.id === "home" ? "away" : "home";

      if (highlightedTeams.size === 2) {
        // Both on → show ONLY the team you clicked
        highlightedTeams.delete(other);
      } else if (!highlightedTeams.has(team.id)) {
        // One on, you clicked the other one → add it: both on
        highlightedTeams.add(team.id);
      }
      // (Clicking the team that's already alone changes nothing, so
      // the pitch is never empty.)

      // The list below always shows the team you just clicked
      shownTeam = team.id;
      buildTeamTabs(); // redraw, so the tabs show the new state
      buildPlayerList();
    });

    box.appendChild(tab);
  }
}

// Which badge version the current theme wants (the --badge variable
// in style.css): "" for colour, "-black" or "-white".
// So "argentina" + "-black" + ".svg" = "argentina-black.svg".
function badgeVersion() {
  const version = getComputedStyle(document.body).getPropertyValue("--badge").trim();
  return version === "colour" ? "" : "-" + version;
}

// Runs when a badge image can't be loaded.
// First time (the .svg failed): try the same name as .png.
// Second time (the .png failed too): give up and remove the image.
function badgeMissing(img) {
  if (img.src.endsWith(".svg")) {
    img.src = img.src.replace(".svg", ".png");
  } else {
    img.remove();
  }
}

// Runs when a player photo can't be loaded: try the next format in
// the list. After the last one, remove the image, so the shirt
// number underneath shows instead.
const PHOTO_FORMATS = [".webp", ".jpg", ".png"];

function photoMissing(img) {
  // Which format did we just try? Find it in the list...
  const tried = PHOTO_FORMATS.findIndex((ext) => img.src.endsWith(ext));
  const next = PHOTO_FORMATS[tried + 1];
  // ...and swap in the next one, or give up
  if (next) {
    img.src = img.src.slice(0, -PHOTO_FORMATS[tried].length) + next;
  } else {
    img.remove();
  }
}

// The player list: starters first, then substitutes
function buildPlayerList() {
  const list = document.getElementById("player-list");
  list.innerHTML = "";

  const players = currentTeam().players;
  const starters = players.filter((p) => !p.cameOn);
  const subs = players.filter((p) => p.cameOn);

  // The team name in the heading, so it's clear whose list this is
  // when both teams are highlighted
  addListHeading(list, currentTeam().name + " · Starting XI");
  for (const p of starters) addPlayerRow(list, p);

  addListHeading(list, "Substitutes");
  for (const p of subs) addPlayerRow(list, p);
}

function addListHeading(list, text) {
  const li = document.createElement("li");
  li.className = "list-heading label";
  li.textContent = text;
  list.appendChild(li);
}

// One row: icon with shirt number, name, number of actions
function addPlayerRow(list, player) {
  const row = document.createElement("li");
  row.className = "player " + player.team;
  if (selectedPlayers.has(player.id)) row.classList.add("selected");

  // For substitutes, a small line saying when they came on.
  // parseInt("79:24") = 79; in football, 79:24 is "the 80th minute".
  const onLine = player.cameOn
    ? `<small>On ${parseInt(player.cameOn) + 1}'</small>`
    : "";

  row.innerHTML = `
    ${playerIconHTML(player)}
    <span class="player-name">${player.name}${onLine}</span>
    <span class="label" title="Recorded actions">${player.actions}</span>
  `;

  // Click = switch this player on or off. Switching someone ON also
  // shows their card; switching off the player on the card hides it.
  row.addEventListener("click", () => {
    if (selectedPlayers.has(player.id)) {
      selectedPlayers.delete(player.id);
      if (cardPlayer === player) cardPlayer = null;
    } else {
      selectedPlayers.add(player.id);
      cardPlayer = player;
    }
    row.classList.toggle("selected");
    updatePlayerCard();
  });

  list.appendChild(row);
}

// The round icon: photo on top of the shirt number (same trick as
// the badges). Photos are in one folder per team, named by player
// id: assets/players/France/3009.webp (see assets/players/README.txt).
// We try .webp first; photoMissing() tries the other formats.
// Used by the list AND the player card.
function playerIconHTML(player) {
  // player.team is "home"/"away"; the folder uses the team's name
  const teamName = teams.find((t) => t.id === player.team).name;
  const photoFile = "assets/players/" + teamName + "/" + player.id + ".webp";
  return `
    <span class="player-icon">
      ${player.num}
      <img src="${photoFile}" alt="" onerror="photoMissing(this)">
    </span>
  `;
}


// ---------- The player card ----------
// Which player the card is about (null = no card)
let cardPlayer = null;

// Count up what the card's player has done so far and show it.
// Called when you click a player, and every second by the timeline,
// so the numbers grow as the match plays.
function updatePlayerCard() {
  const card = document.getElementById("player-card");

  // Nobody to show: hide the card
  if (!cardPlayer) {
    card.hidden = true;
    return;
  }
  card.hidden = false;

  // All of this player's events up to the current moment
  const mine = matchData.events.filter(
    (e) => e.player === cardPlayer.id && e.t <= currentTime
  );

  // Sort them into groups
  const passes = mine.filter((e) => e.type === "Pass");
  const completed = passes.filter((e) => e.outcome === "Complete");
  const shots = mine.filter((e) => e.type === "Shot");
  const goals = shots.filter((e) => e.outcome === "Goal");
  const xg = shots.reduce((total, s) => total + s.xg, 0);
  const foulsCommitted = mine.filter((e) => e.type === "Foul Committed");
  const foulsWon = mine.filter((e) => e.type === "Foul Won");
  // Cards are markers, not events: this player's, up to now
  const cards = matchData.markers.filter(
    (m) => m.kind === "card" && m.player === cardPlayer.id && m.t <= currentTime
  );
  // "Other actions" = everything except what has its own row above,
  // and ball receipts (a receipt is just the other end of a pass)
  const ownRow = ["Pass", "Shot", "Ball Receipt*", "Foul Committed", "Foul Won"];
  const other = mine.filter((e) => !ownRow.includes(e.type));

  // Pass accuracy, as a whole percentage. Math.round(87.4) = 87.
  // No passes yet? Show a dash instead of dividing by zero.
  const accuracy = passes.length > 0
    ? Math.round((completed.length / passes.length) * 100) + "%"
    : "–";

  // The 3 most common other actions, like "Carry 31 · Pressure 9"
  const breakdown = topTypes(other, 3)
    .map(([type, n]) => `${type} ${n}`)
    .join(" · ");

  const teamName = teams.find((t) => t.id === cardPlayer.team).name;
  const until = currentTime >= matchLength ? "full time" : matchMinute(currentTime);

  card.className = "player-card " + cardPlayer.team;
  card.innerHTML = `
    <button class="card-close" title="Close" onclick="closePlayerCard()">×</button>
    <div class="card-head">
      ${playerIconHTML(cardPlayer)}
      <div>
        <div class="card-name">${cardPlayer.name}</div>
        <div class="label">#${cardPlayer.num} · ${teamName} · up to ${until}</div>
      </div>
    </div>
    <div class="card-row"><span class="label">Passes</span>
      <span>${completed.length} / ${passes.length} <small>${accuracy}</small></span></div>
    <div class="card-row"><span class="label">Shots</span><span>${shots.length}</span></div>
    <div class="card-row"><span class="label">Goals</span><span>${goals.length}</span></div>
    <div class="card-row"><span class="label">xG</span><span>${xg.toFixed(2)}</span></div>
    <div class="card-row"><span class="label">Fouls committed</span><span>${foulsCommitted.length}</span></div>
    <div class="card-row"><span class="label">Fouls won</span><span>${foulsWon.length}</span></div>
    <div class="card-row"><span class="label">Cards</span><span>${cardIcons(cards)}</span></div>
    <div class="card-row"><span class="label">Other actions</span><span>${other.length}</span></div>
    <div class="card-breakdown">${breakdown}</div>
  `;
}

// Is this card a red one? StatsBomb writes "Yellow Card",
// "Second Yellow" (= sent off) and "Red Card".
function isRedCard(m) {
  return m.card === "Red Card" || m.card === "Second Yellow";
}

// Little card shapes for the player card, or a dash if none.
// .map() makes one <span> per card, .join("") glues them together.
function cardIcons(cards) {
  if (cards.length === 0) return "–";
  return cards
    .map((m) => `<span class="card-icon ${isRedCard(m) ? "red" : "yellow"}"></span>`)
    .join("");
}

function closePlayerCard() {
  cardPlayer = null;
  updatePlayerCard();
}

// Count how often each event type appears, and return the most
// common ones, biggest first: [["Carry", 31], ["Pressure", 9], ...]
function topTypes(events, howMany) {
  const counts = {}; // e.g. { Carry: 31, Pressure: 9 }
  for (const e of events) {
    // "|| 0": if this type isn't counted yet, start from 0
    counts[e.type] = (counts[e.type] || 0) + 1;
  }
  // Object.entries turns { Carry: 31 } into [["Carry", 31]],
  // then we sort biggest count first and keep the first few
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, howMany);
}
