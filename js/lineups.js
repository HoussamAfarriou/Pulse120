// =============================================================
//  PULSE 120'  –  LINEUPS AND FORMATIONS
//  Places the player dots in their team's real formation (4-3-3,
//  4-2-3-1...), the way a TV lineup graphic does. Follows the
//  match: substitutes take the place of the player they replaced,
//  and formation changes move everyone to their new spot.
//  (No running around: the data has no record of where players
//  were between their actions, so we don't pretend it does.)
//  Data: lineups_3869685.json (StatsBomb "Starting XI" and
//  "Tactical Shift" events), loaded in preload() in sketch.js.
// =============================================================

let lineupData; // filled in by preload()

// ---------- Where each position stands ----------
// StatsBomb numbers every position from 1 (Goalkeeper) to 25. Here is
// a spot for each one, in metres, in a team's OWN half, attacking
// towards +x (like the data). Small y = the team's LEFT side: we
// checked this in the data, Di María (Left Wing) averages y = 11.
// mirrorForTeam() later mirrors France into the other half.
//
// Rows from back to front:  goal 4 m · defence 15 m · wing backs 22 m
//                           · holding mid 24 m · midfield 33 m
//                           · attacking mid / wingers 42 m · strikers 49 m
const POSITION_SPOTS = {
  1: [4, 34], // Goalkeeper
  2: [15, 60], // Right Back
  3: [15, 44], // Right Center Back
  4: [15, 34], // Center Back
  5: [15, 24], // Left Center Back
  6: [15, 8], // Left Back
  7: [22, 62], // Right Wing Back
  8: [22, 6], // Left Wing Back
  9: [24, 44], // Right Defensive Midfield
  10: [24, 34], // Center Defensive Midfield
  11: [24, 24], // Left Defensive Midfield
  12: [33, 60], // Right Midfield
  13: [33, 46], // Right Center Midfield
  14: [33, 34], // Center Midfield
  15: [33, 22], // Left Center Midfield
  16: [33, 8], // Left Midfield
  17: [42, 58], // Right Wing
  18: [42, 46], // Right Attacking Midfield
  19: [42, 34], // Center Attacking Midfield
  20: [42, 22], // Left Attacking Midfield
  21: [42, 10], // Left Wing
  22: [49, 42], // Right Center Forward
  23: [49, 34], // Striker / Center Forward
  24: [49, 26], // Left Center Forward
  25: [45, 34], // Secondary Striker
};


// ---------- Who plays where, at time t? ----------
// Returns a Map: player id → position number, for one team.
//   1. Start from the team's latest formation at or before t.
//   2. Replay every substitution since then: the new player takes
//      the position of the one who went off.
//   3. Anyone sent off (red card) leaves the pitch.
function lineupAt(teamName, t) {
  // 1. The latest formation: walk through them in time order and
  //    keep overwriting, so the last one that's not in the future wins
  let latest = null;
  for (const f of lineupData.formations) {
    if (f.team === teamName && f.t <= t) latest = f;
  }
  if (!latest) return new Map();

  const positions = new Map();
  for (const slot of latest.lineup) positions.set(slot.player, slot.position);

  // 2 + 3. What happened after that formation, up to now
  for (const m of matchData.markers) {
    if (m.team !== teamName || m.t <= latest.t || m.t > t) continue;

    if (m.kind === "substitution" && positions.has(m.player)) {
      positions.set(m.playerIn, positions.get(m.player));
      positions.delete(m.player);
    }
    if (m.kind === "card" && isRedCard(m)) positions.delete(m.player);
  }
  return positions;
}

// The formation's name at time t, like "4-3-3"
function formationAt(teamName, t) {
  let name = "";
  for (const f of lineupData.formations) {
    if (f.team === teamName && f.t <= t) name = f.formation;
  }
  return name;
}


// The spot in the formation where a player stands, or null if they
// aren't on the pitch at time t
function targetSpot(team, playerId, t) {
  const position = lineupAt(team.name, t).get(playerId);
  if (position === undefined) return null;
  const [x, y] = POSITION_SPOTS[position];
  // Already in our pitch's metres: only mirror France into the right half
  return mirrorForTeam(team.id, x, y);
}