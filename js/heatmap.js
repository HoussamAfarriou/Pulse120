// =============================================================
//  PULSE 120'  –  THE 3D TERRAIN
//  Every event raises a smooth bell-shaped hill, centred exactly
//  where it happened. Overlapping hills add up, so busy areas grow
//  into mountains. The result is drawn as ONE smooth surface, like
//  a cloth draped over the pitch. Colour = team (red = Argentina,
//  blue = France) AND intensity (pale = quiet → deep = busy).
// =============================================================

// ---------- Settings: tweak these ----------
const MESH_STEP = 1.25; // distance between surface points, in metres (smaller = finer, slower)
const HILL_RADIUS = 10; // how far one event's hill reaches, in metres (bigger = softer, rounder)
const HILL_SMOOTHNESS = 4; // the power in the hill formula: higher = more bell-shaped
const MAX_HEIGHT = 12; // height of the highest point at full time, in metres
const SHOT_BOOST = 15; // extra hill per 1.0 xG (a penalty, xG 0.78, is ~12 events tall)
const HEAT_EASING = 0.12; // how quickly the surface moves to its new shape
const FLAT = 0.0005; // below this (0–1) the ground counts as flat: not drawn
const HEAT_OPACITY = 0.7; // how solid the hills are: 1 = solid, 0 = invisible

// Where the surface's flat parts sit, relative to the pitch lines
// (which are at 0; the grass is at -0.5). Between the two: it rests
// ON the grass, and the lines still show on flat ground.
const BASE_Z = -0.25;

// Light for the shading: where the light comes from, as an arrow in
// pitch coordinates (x along the pitch, y across, z up). Its length
// doesn't matter, only its direction (we "normalise" it below).
const LIGHT_DIR = normaliseVector([-0.5, -0.7, 1]);
const AMBIENT = 0.55; // how bright a slope facing AWAY from the light still is (0–1)

// ---------- The mesh ----------
// The surface is a grid of points ("vertices"). Each has a height.
// nx × ny points, spaced stepX / stepY metres apart.
let nx, ny, stepX, stepY;

// Heights from each team's events, one number per point, row after
// row: point (i, j) is at position j * nx + i.
// "Target" = what it should be now; "shown" = what we draw (it eases
// towards the target each frame, so hills rise smoothly).
let targetHome, targetAway, shownHome, shownAway;

// The highest point at FULL TIME for the current filter. Every
// height is divided by this, so the scale stays fixed all match.
let heatScale = 1;

// For noticing changes (see updateHeatmap)
let heatFilterKey = "";
let lastHeatSecond = -1;

function setupHeatmap() {
  // +1 because 10 gaps need 11 points (like fence posts)
  nx = Math.round(PITCH_LENGTH / MESH_STEP) + 1; // 85
  ny = Math.round(PITCH_WIDTH / MESH_STEP) + 1; // 55
  stepX = PITCH_LENGTH / (nx - 1);
  stepY = PITCH_WIDTH / (ny - 1);

  // Float32Array: a list made only for numbers, starts as zeros
  targetHome = new Float32Array(nx * ny);
  targetAway = new Float32Array(nx * ny);
  shownHome = new Float32Array(nx * ny);
  shownAway = new Float32Array(nx * ny);
}

// ---------- How big a hill does one event make? ----------
// 0 = this event doesn't count. Follows the layer buttons, so the
// terrain always shows what you've chosen to look at.
function heatOf(e) {
  if (e.type === "Ball Receipt*") return 0; // = the end of a pass: would count moves twice
  if (e.type === "Pass") return layers.pass ? 1 : 0;
  if (e.type === "Shot") return layers.shot ? 1 + e.xg * SHOT_BOOST : 0;
  if (e.type === "Foul Committed") return layers.fouls ? 1 : 0;
  return layers.other ? 1 : 0;
}

// ---------- Building the terrain ----------
// Add up every event's hill, for every event up to time "until".
function buildTerrain(until) {
  const home = new Float32Array(nx * ny);
  const away = new Float32Array(nx * ny);
  const isShown = showFilter(); // highlighted teams + picked players (teams.js)
  const r2 = HILL_RADIUS * HILL_RADIUS;

  for (const e of matchData.events) {
    if (e.t > until) continue;
    if (!isShown(e.side, e.player)) continue;

    const weight = heatOf(e);
    if (weight === 0) continue;
    const grid = e.side === "home" ? home : away;

    // Only the points within HILL_RADIUS of the event can be raised,
    // so we only visit those (a small square around it), not all
    // 4,675 points. That keeps this fast.
    const iFrom = Math.max(0, Math.floor((e.px - HILL_RADIUS) / stepX));
    const iTo = Math.min(nx - 1, Math.ceil((e.px + HILL_RADIUS) / stepX));
    const jFrom = Math.max(0, Math.floor((e.py - HILL_RADIUS) / stepY));
    const jTo = Math.min(ny - 1, Math.ceil((e.py + HILL_RADIUS) / stepY));

    for (let j = jFrom; j <= jTo; j++) {
      for (let i = iFrom; i <= iTo; i++) {
        // Distance² from this point to the EXACT event position
        // (Pythagoras, without the square root: we only compare it)
        const dx = i * stepX - e.px;
        const dy = j * stepY - e.py;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue; // outside the hill

        // THE HILL SHAPE: (1 - d²/r²) to the power 4.
        //   1 at the centre, 0 at the edge.
        //   The power makes it a BELL: a round top, steep-ish sides
        //   and a long soft foot that melts into the grass with no
        //   edge or crease (it's flat in every direction where it
        //   ends). Power 2 = pointier cones, 6+ = narrower bells.
        const k = 1 - d2 / r2;
        grid[j * nx + i] += weight * Math.pow(k, HILL_SMOOTHNESS);
      }
    }
  }
  return { home, away };
}

// ---------- Every frame (called from draw() in sketch.js) ----------
function updateHeatmap() {
  // 1. Did the FILTER change (teams, players, layer buttons)? Then
  //    find the new full-time maximum, so the height scale fits the
  //    new data. The "key" is a text describing the filter; if it
  //    differs from last time, something changed.
  const key =
    [...highlightedTeams].sort().join(",") +
    "|" +
    [...selectedPlayers].sort().join(",") +
    "|" +
    // Only the layers that change the hills. The list after
    // "layers" tells JSON.stringify which keys to include, so
    // switching the Players dots on/off doesn't rebuild anything.
    JSON.stringify(layers, ["pass", "shot", "fouls", "other"]);
  if (key !== heatFilterKey) {
    heatFilterKey = key;
    const full = buildTerrain(Infinity);
    let highest = 0;
    for (let k = 0; k < full.home.length; k++) {
      highest = Math.max(highest, full.home[k] + full.away[k]);
    }
    heatScale = highest || 1; // || 1: never divide by 0
    lastHeatSecond = -1; // forces a rebuild below
  }

  // 2. Rebuild up to "now" only when the clock reaches a new whole
  //    second (like the stats), not 60 times a second.
  const second = Math.floor(currentTime);
  if (second !== lastHeatSecond) {
    lastHeatSecond = second;
    const now = buildTerrain(currentTime);
    targetHome = now.home;
    targetAway = now.away;
  }

  // 3. Every point eases towards its target height
  for (let k = 0; k < shownHome.length; k++) {
    shownHome[k] = lerp(shownHome[k], targetHome[k], HEAT_EASING);
    shownAway[k] = lerp(shownAway[k], targetAway[k], HEAT_EASING);
  }
}

// Height of point k, from 0 (flat) to 1 (highest at full time)
function level(k) {
  return Math.min((shownHome[k] + shownAway[k]) / heatScale, 1);
}

// The height of the surface (in 3D units) at ANY spot on the pitch,
// even between mesh points: blends the 4 points around it
// ("bilinear interpolation"). Used to rest markers on the hills.
function terrainZ(px, py) {
  const fi = constrain(px / stepX, 0, nx - 1.001);
  const fj = constrain(py / stepY, 0, ny - 1.001);
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const tx = fi - i; // how far between point i and i+1 (0–1)
  const ty = fj - j;
  const top = lerp(level(j * nx + i), level(j * nx + i + 1), tx);
  const bottom = lerp(level((j + 1) * nx + i), level((j + 1) * nx + i + 1), tx);
  return lerp(top, bottom, ty) * MAX_HEIGHT * S;
}

// ---------- Drawing (called from drawPitch() in sketch.js) ----------
// Inside drawPitch's push/pop, so (0, 0) is the pitch's corner.
function drawHeatmap() {
  if (!layers.heat) return;

  // Colours as plain numbers [r, g, b], read from the theme
  const ground = themeColours.pitchSurface.levels;
  // Each team's own intensity scale (see teamScale below):
  // pale (quiet) → the team colour → deep (busy)
  const homeScale = teamScale(themeColours.home.levels); // Argentina, red
  const awayScale = teamScale(themeColours.away.levels); // France, blue

  // How bright FLAT ground is under our light. Every shade below is
  // divided by this, so flat ground comes out at exactly 1 = the
  // pitch's own colour. That way the surface is invisible where it
  // meets the grass: no edge, no seam, it looks like ONE surface.
  const flatShade = AMBIENT + (1 - AMBIENT) * Math.max(0, LIGHT_DIR[2]);

  // 1. Work out every point's position, colour and shade once
  const z = new Float32Array(nx * ny);
  const rgb = new Float32Array(nx * ny * 3);

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const v = level(k);
      // Flat ground rests on the grass (BASE_Z); hills rise from it
      z[k] = BASE_Z + v * MAX_HEIGHT * S;

      // COLOUR = TEAM + INTENSITY, two questions answered at once:
      //   Which team?  the hue: red = Argentina, blue = France.
      //   How busy?    the shade: pale when quiet, deep when busy,
      //                picked by height v on the team's own scale.
      const homeHeat = heatColour(homeScale, v);
      const awayHeat = heatColour(awayScale, v);

      // Where BOTH teams were active, blend the two by their share:
      // 1 = all Argentina, 0 = all France, 0.5 = half and half
      const total = shownHome[k] + shownAway[k];
      const share = total > 0 ? shownHome[k] / total : 0.5;
      const heat = [0, 1, 2].map(
        (c) => awayHeat[c] + (homeHeat[c] - awayHeat[c]) * share,
      );

      // How strongly coloured: the very foot of a hill fades into
      // the pitch colour. "Smoothstep" (a·a·(3 − 2a)) eases in AND
      // out, so the colour has no visible line where it starts.
      const a = Math.min(1, v * 8);
      const amount = a * a * (3 - 2 * a);

      // SHADING: which way does the surface face here? (its
      // "normal"). Worked out from the slope to the neighbours.
      // The more it faces the light, the brighter.
      const n = surfaceNormal(i, j);
      const facing = Math.max(
        0,
        n[0] * LIGHT_DIR[0] + n[1] * LIGHT_DIR[1] + n[2] * LIGHT_DIR[2],
      );
      const shade = (AMBIENT + (1 - AMBIENT) * facing) / flatShade;

      for (let c = 0; c < 3; c++) {
        const colour = ground[c] + (heat[c] - ground[c]) * amount;
        rgb[k * 3 + c] = Math.min(255, colour * shade);
      }
    }
  }

  // 2. Draw the surface as triangles: every square between four
  //    neighbouring points = two triangles. Squares that are
  //    completely flat are skipped, so the pitch and its lines stay
  //    visible wherever nothing happened.
  // SEE-THROUGH: every colour gets an alpha (HEAT_OPACITY), so the
  // pitch and its lines show through the hills.
  // One catch: normally a surface writes down "I'm here, at this
  // depth" and nothing behind it gets drawn. With a see-through
  // surface that would hide the BACK of a hill behind its front,
  // in odd triangle-shaped patches. depthMask(false) tells WebGL:
  // draw the colour, but don't write the depth. drawingContext is
  // the browser's WebGL tool underneath p5.
  const gl = drawingContext;
  gl.depthMask(false);

  push();
  noStroke();
  beginShape(TRIANGLES);
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i; // top-left corner
      const b = a + 1; // top-right
      const c = a + nx; // bottom-left (one row further)
      const d = c + 1; // bottom-right

      if (
        level(a) < FLAT &&
        level(b) < FLAT &&
        level(c) < FLAT &&
        level(d) < FLAT
      )
        continue;

      // A square can be cut into two triangles along either
      // diagonal: a–d or b–c. Cutting along the WRONG one leaves a
      // fold or a crease in a curved slope. So we cut along the
      // diagonal whose two ends are closest in height: that one
      // follows the surface's real curve.
      if (Math.abs(z[a] - z[d]) < Math.abs(z[b] - z[c])) {
        // cut a–d
        meshPoint(a, i, j, z, rgb);
        meshPoint(b, i + 1, j, z, rgb);
        meshPoint(d, i + 1, j + 1, z, rgb);
        meshPoint(a, i, j, z, rgb);
        meshPoint(d, i + 1, j + 1, z, rgb);
        meshPoint(c, i, j + 1, z, rgb);
      } else {
        // cut b–c
        meshPoint(a, i, j, z, rgb);
        meshPoint(b, i + 1, j, z, rgb);
        meshPoint(c, i, j + 1, z, rgb);
        meshPoint(b, i + 1, j, z, rgb);
        meshPoint(d, i + 1, j + 1, z, rgb);
        meshPoint(c, i, j + 1, z, rgb);
      }
    }
  }

  // 3. EDGE WALLS. Where a hill reaches the edge of the pitch, its
  //    side would be open and you could see under the surface. So
  //    along all four edges we hang a "skirt": a wall from the
  //    surface straight down to the grass, in the same colour.
  for (let i = 0; i < nx - 1; i++) {
    skirt(i, 0, i + 1, 0, z, rgb); // top edge
    skirt(i, ny - 1, i + 1, ny - 1, z, rgb); // bottom edge
  }
  for (let j = 0; j < ny - 1; j++) {
    skirt(0, j, 0, j + 1, z, rgb); // left edge
    skirt(nx - 1, j, nx - 1, j + 1, z, rgb); // right edge
  }
  endShape();
  pop();

  // Back to normal for everything drawn after the hills
  gl.depthMask(true);
}

// A team's intensity scale, made from its one colour [r, g, b]:
//   0   quiet: PALE  = 70% of the way to white
//   0.5        the team colour itself
//   1   busy:  DEEP  = the team colour at 40% brightness
const PALE = 0.7;
const DEEP = 0.4;

function teamScale(team) {
  const pale = [0, 1, 2].map((c) => team[c] + (255 - team[c]) * PALE);
  const deep = [0, 1, 2].map((c) => team[c] * DEEP);
  return [pale, [team[0], team[1], team[2]], deep];
}

// The colour for height v (0–1) on a scale. The scale's colours sit
// evenly from 0 to 1 (with 3 colours: at 0, 0.5 and 1); anything in
// between is a blend of the two either side. E.g. v = 0.6 is 20% of
// the way from the team colour (0.5) to deep (1).
function heatColour(scale, v) {
  const position = v * (scale.length - 1); // 0.6 → 1.2
  const lower = Math.min(Math.floor(position), scale.length - 2); // 1 = team colour
  const f = position - lower; // 0.2 = how far towards the next one
  const from = scale[lower];
  const to = scale[lower + 1];
  return [
    from[0] + (to[0] - from[0]) * f,
    from[1] + (to[1] - from[1]) * f,
    from[2] + (to[2] - from[2]) * f,
  ];
}

// One corner of a triangle: its colour, then its position.
// The 4th number in fill() is the alpha: 0–255 see-through amount.
function meshPoint(k, i, j, z, rgb) {
  fill(rgb[k * 3], rgb[k * 3 + 1], rgb[k * 3 + 2], HEAT_OPACITY * 255);
  vertex(i * stepX * S, j * stepY * S, z[k]);
}

// One piece of the edge wall, between edge points (i1, j1) and
// (i2, j2): two triangles from the surface down to the grass.
// Skipped where the edge is flat (nothing to cover).
function skirt(i1, j1, i2, j2, z, rgb) {
  const k1 = j1 * nx + i1;
  const k2 = j2 * nx + i2;
  if (level(k1) < FLAT && level(k2) < FLAT) return;

  // The wall is a bit darker than the top, like a shadowed side
  const wallPoint = (k, i, j, height) => {
    fill(
      rgb[k * 3] * 0.8,
      rgb[k * 3 + 1] * 0.8,
      rgb[k * 3 + 2] * 0.8,
      HEAT_OPACITY * 255,
    );
    vertex(i * stepX * S, j * stepY * S, height);
  };
  wallPoint(k1, i1, j1, z[k1]);
  wallPoint(k2, i2, j2, z[k2]);
  wallPoint(k1, i1, j1, BASE_Z);
  wallPoint(k2, i2, j2, z[k2]);
  wallPoint(k2, i2, j2, BASE_Z);
  wallPoint(k1, i1, j1, BASE_Z);
}

// Which way the surface faces at point (i, j), as an arrow of
// length 1. Steep slope to the right = arrow leans left, and so on.
function surfaceNormal(i, j) {
  const h = (ii, jj) =>
    level(constrain(jj, 0, ny - 1) * nx + constrain(ii, 0, nx - 1)) *
    MAX_HEIGHT;
  // How much the height changes per metre, along x and along y
  const slopeX = (h(i + 1, j) - h(i - 1, j)) / (2 * stepX);
  const slopeY = (h(i, j + 1) - h(i, j - 1)) / (2 * stepY);
  return normaliseVector([-slopeX, -slopeY, 1]);
}

// Make an arrow length 1, keeping its direction
function normaliseVector(v) {
  const length = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / length, v[1] / length, v[2] / length];
}
