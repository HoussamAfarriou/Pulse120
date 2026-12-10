// =============================================================
//  PULSE 120'  –  the 3D pitch, the camera, and loading the match
// =============================================================

// ---------- The match data ----------
// The cleaned StatsBomb file of the 2022 World Cup final, stored in
// data/match.js (a copy of pulse120_3869685.json).
// Data: StatsBomb Open Data. Don't upload or share this file
// (see the licence notes in data-evaluation.md).
let matchData; // filled in by preload()

// ---------- Pitch size, in METRES ----------
// Our data file measures the pitch as 105 x 68 metres (a standard
// pitch). Using the same numbers means every event's x and y drop
// straight onto our pitch, with no converting.
const PITCH_LENGTH = 105;
const PITCH_WIDTH = 68;

// The real markings, in metres (the official measurements).
const PENALTY_DEPTH = 16.5; // penalty box: how far it reaches in
const PENALTY_WIDTH = 40.32; // penalty box: how wide it is
const SIX_DEPTH = 5.5; // six-yard box
const SIX_WIDTH = 18.32;
const SPOT_DIST = 11; // penalty spot: distance from the goal line
const CIRCLE_RADIUS = 9.15; // centre circle AND penalty arc
const GOAL_WIDTH = 7.32;
const GOAL_DEPTH = 2; // how far the goal sticks out behind the line

// Scale: how many 3D units one metre becomes.
// It's fixed now: instead of resizing the pitch to fit the box,
// we move the CAMERA closer or further away (see fitCamera()).
const S = 5;

// The camera's field of view: how wide its "lens" is.
// A narrow lens (30 degrees) is like a zoom lens far away: less
// distortion, so the near corner doesn't balloon up when it turns
// towards you. That's the look of TV and stats-site graphics.
const FOV = Math.PI / 6;

// How far the pitch is tipped back (60 degrees). This stays fixed,
// so the pitch can never flip upside down.
const TILT = Math.PI / 3;

// ---------- Rotation ----------
// spin       = the angle we draw at right now
// targetSpin = the angle the mouse asked for
// Each frame, spin moves a bit towards targetSpin, which makes the
// turning feel smooth instead of jumpy.
let spin = 0;
let targetSpin = 0;
let dragging = false;

// ---------- Zoom ----------
// Same idea as spin: zoom is what we draw, targetZoom is what the
// scroll wheel asked for. 1 = the whole pitch fits, 4 = 4x bigger.
let zoom = 1;
let targetZoom = 1;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

// ---------- Pan (sliding the view around) ----------
// Same smoothing idea again. panX / panY = how far the camera has
// slid sideways / up-down (in 3D units). 0 = centred on the pitch.
let panX = 0;
let targetPanX = 0;
let panY = 0;
let targetPanY = 0;

// Every key has a number (a "key code"). The space bar's is 32.
const SPACE = 32;

// ---------- Feel settings: tweak these ----------
// How much the pitch turns per pixel the mouse moves. Smaller = slower
// and finer. (Started at 0.01.)
const ROTATE_SPEED = 0.003;
// How far the view slides compared to the mouse. 1 = exactly under
// the mouse, 0.5 = half as far.
const SLIDE_SPEED = 0.6;
// How quickly the view catches up with the mouse each frame (0 to 1).
// Higher = follows more tightly, so it stops where you stop.
// Lower = floatier, with more drift after you let go. (Was 0.15.)
const EASING = 0.3;

// How far away the camera stands (set in fitCamera())
let baseDistance;

// The HTML box the canvas lives in (id="pitch-view" in index.html)
let viewBox;

// ---------- Theme colours ----------
// The colours live in style.css (so ONE file decides the whole look).
// readThemeColours() copies them in here, and drawPitch() uses them.
let themeColours = {};

// The penalty arc is the part of the 9.15 m circle (around the
// penalty spot) that sits outside the box. The box edge is
// 16.5 - 11 = 5.5 m in front of the spot, so trigonometry gives the
// angle where the circle meets the edge: acos(5.5 / 9.15).
const ARC_ANGLE = Math.acos((PENALTY_DEPTH - SPOT_DIST) / CIRCLE_RADIUS);


// p5 runs preload() BEFORE setup(). The data itself is already loaded:
// index.html loads data/match.js and data/lineups.js with <script>
// tags, and those files create MATCH_DATA and LINEUP_DATA.
// (We don't use loadJSON() here: browsers block it when you open
// index.html by double-clicking. <script> files are still allowed.)
function preload() {
  matchData = MATCH_DATA;
  // The teams' formations, for placing the player dots (js/lineups.js)
  lineupData = LINEUP_DATA;
}

function setup() {
  // Find the box from index.html and make the canvas exactly its size.
  viewBox = document.getElementById("pitch-view");

  // Smooth edges ("anti-aliasing"): without it, slanted lines get
  // jagged staircase edges. Some browsers (Chrome, Safari) turn it
  // on by themselves, others (Firefox) don't, so we ask for it.
  // It must be set BEFORE the canvas is made.
  setAttributes("antialias", true);

  // The third argument, WEBGL, switches p5 into 3D mode.
  // In 3D mode (0, 0) is the CENTRE of the canvas, not the top-left.
  const cnv = createCanvas(viewBox.clientWidth, viewBox.clientHeight, WEBGL);

  // Move the canvas into the box (by default p5 adds it to the
  // end of the page).
  cnv.parent(viewBox);

  // Only react to drags that START on the canvas, so dragging on the
  // stats panel never moves the pitch. (Whether a drag rotates or
  // slides is decided in mouseDragged(), by the space bar.)
  cnv.mousePressed(() => (dragging = true));

  // Double-click: reset the view (straight, unzoomed, centred).
  cnv.doubleClicked(() => {
    targetSpin = 0;
    targetZoom = 1;
    targetPanX = 0;
    targetPanY = 0;
  });

  setupThemeSwitch();
  readThemeColours();

  // Turn the match data into teams and fill in the page
  // (in js/teams.js, js/stats.js and js/timeline.js)
  buildTeams(matchData);
  setupTeamsPanel();
  fillMatchInfo(matchData);
  setupTimeline(matchData);
  setupLayerButtons();
  setupBallCard(); // the "On the ball" card opens and folds (stats.js)
  setupHeatmap();
  fitCamera();

  // KEEP THE CANVAS THE SAME SIZE AS ITS BOX, ALWAYS.
  // We measured the box above, but that first measurement can be
  // wrong: when the page is still being built, things are still
  // moving around (p5 adds a temporary canvas to the page, the
  // fonts load in late and change the top bar's height...). So the
  // box ends up a different size than when we measured it.
  //
  // A ResizeObserver "watches" an HTML element and runs our function
  // every time that element changes size, for ANY reason. So the
  // canvas always gets stretched to fill the box exactly.
  const watcher = new ResizeObserver(() => {
    resizeCanvas(viewBox.clientWidth, viewBox.clientHeight);
    fitCamera();
  });
  watcher.observe(viewBox);
}

function draw() {
  // clear() wipes the canvas to fully see-through, instead of
  // painting a colour. So the box behind it (its colour and, in the
  // Trackday theme, its faint grid) shows through, in every theme.
  clear();

  // Move the match clock forward (js/timeline.js), then let the
  // heat follow it (js/heatmap.js)
  updateTimeline();
  updateHeatmap();

  // Ease towards the targets: cover EASING (30%) of the gap each frame.
  spin = lerp(spin, targetSpin, EASING);
  zoom = lerp(zoom, targetZoom, EASING);
  panX = lerp(panX, targetPanX, EASING);
  panY = lerp(panY, targetPanY, EASING);

  // ZOOM LIKE A CAMERA LENS, not by walking closer.
  // Walking the camera closer made the near edge grow much faster
  // than the far edge (like a face too close to a phone camera), so
  // the bottom of the pitch shot off the screen first.
  // A zoom lens magnifies near and far by the same amount instead:
  // we just make the lens's angle narrower. Zoom 2 = half as wide.
  const zoomedFov = 2 * atan(tan(FOV / 2) / zoom);
  perspective(zoomedFov, width / height, 10, 20000);

  // KEEP THE PITCH CENTRED ON SCREEN.
  // The near half of the tipped pitch looks bigger than the far half,
  // so the pitch sits a bit low. centreY is how far down we need to
  // aim the camera to put it in the middle. (It doesn't depend on
  // the spin, so it never changes while you rotate.)
  const centreY = findPitchCentre();

  // camera(where the camera is, what it looks at, which way is up)
  // Camera and target both move by the same amount (sideways by
  // panX, up/down by centreY + panY): the camera slides without
  // turning, like a camera on a rail.
  const camX = panX;
  const camY = centreY + panY;
  camera(camX, camY, baseDistance, camX, camY, 0, 0, 1, 0);

  // ORDER MATTERS here:
  // 1. A plane in p5 starts out standing up, facing you like a wall.
  //    rotateX tips it back into a floor seen from above at an angle.
  rotateX(TILT);
  // 2. Now we're "inside" the tipped floor, its Z axis points
  //    straight up out of the grass. Turning around Z spins the
  //    pitch like a record on a turntable.
  rotateZ(spin);

  drawPitch();
}

// ---------- Mouse drag: rotate, or slide (any direction) while holding space ----------
function mouseDragged() {
  // Ignore drags that didn't start on the canvas.
  if (!dragging) return;

  // We check the space bar on EVERY drag movement, not just when
  // the click started. So you can even press or let go of space in
  // the middle of a drag and it switches between rotate and slide.
  if (keyIsDown(SPACE)) {
    // We want the pitch to follow the mouse exactly, like dragging a
    // map. So turn "pixels moved" into "3D units moved".
    // The screen shows a slice of the 3D world that is
    // 2 × distance × tan(half the lens angle) tall. Divide by the
    // canvas height in pixels = how many 3D units one pixel covers.
    // Zooming in shrinks that slice, so we divide by zoom too.
    const unitsPerPixel = (2 * baseDistance * tan(FOV / 2)) / zoom / height;

    // Minus: dragging right moves the CAMERA left, so the pitch
    // appears to move right, under your mouse. Same for up/down:
    // movedY is how many pixels the mouse moved vertically.
    targetPanX -= movedX * unitsPerPixel * SLIDE_SPEED;
    targetPanY -= movedY * unitsPerPixel * SLIDE_SPEED;

    // Don't let the view slide off the pitch: stop at the edge of the
    // circle around it (the same circle as in fitCamera()).
    const limit = (Math.hypot(PITCH_LENGTH, PITCH_WIDTH) / 2) * S;
    targetPanX = constrain(targetPanX, -limit, limit);
    // Up/down the pitch looks squashed, because it's tipped back.
    // cos(TILT) is how much of its depth still shows on screen
    // (cos 60° = 0.5, so half), so the up/down limit is smaller.
    const limitY = limit * cos(TILT);
    targetPanY = constrain(targetPanY, -limitY, limitY);
  } else {
    // No space bar: rotate.
    // movedX = how many pixels the mouse moved sideways since the
    // last frame. When rotating, up/down movement is ignored on
    // purpose, so the pitch can't tip over.
    // The minus sign flips the direction, so dragging right turns
    // the front of the pitch to the right.
    targetSpin -= movedX * ROTATE_SPEED;
  }
}

function mouseReleased() {
  dragging = false;
}

// p5 calls this when any key is pressed. In a browser, the space bar
// normally scrolls the page down. Returning false for space cancels
// that, so holding it only means "slide".
function keyPressed() {
  if (keyCode === SPACE) return false;
}

// ---------- Where is the middle of the pitch on screen? ----------
// First version: we measured the pitch's 4 corners. But as the pitch
// turns, its corners swing up and down, so the "middle" moved every
// frame and the camera chased it: the pitch bounced.
//
// Better: measure a shape that looks the SAME at every angle, a
// circle around the pitch (radius = half the diagonal, the same
// circle as in fitCamera()). Turning a circle changes nothing, so
// its middle never moves, and the camera stays perfectly still.
function findPitchCentre() {
  const radius = (Math.hypot(PITCH_LENGTH, PITCH_WIDTH) / 2) * S;

  // The circle's nearest point (+radius) and furthest point (-radius)
  const nearY = screenY(radius);
  const farY = screenY(-radius);

  return (nearY + farY) / 2;
}

// Where a point on the pitch's centre line, at distance d from the
// centre, appears on screen (up/down). Does by hand what rotateX(TILT)
// and the camera's perspective do.
function screenY(d) {
  // Tip it back like rotateX(TILT) does. Part of the distance
  // becomes "down the screen" (y), part "towards you" (z).
  const y = d * cos(TILT);
  const z = d * sin(TILT);
  // Perspective: things closer to the camera look bigger.
  return (y * baseDistance) / (baseDistance - z);
}

// ---------- Mouse wheel / trackpad: zoom ----------
function mouseWheel(event) {
  // mouseX and mouseY are measured from the canvas's top-left, so
  // this checks "is the mouse over the canvas?". If not, do nothing
  // and let the page scroll normally (e.g. the stats panel).
  const overCanvas =
    mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height;
  if (!overCanvas) return;

  // event.delta is positive when you scroll down (= zoom out) and
  // negative when you scroll up (= zoom in). Multiplying, instead of
  // adding, makes every scroll step feel the same size whether
  // you're zoomed in or out.
  targetZoom *= 1 - event.delta * 0.001;

  // constrain() keeps a number between a minimum and a maximum, so
  // you can't zoom out past "whole pitch" or in too close.
  targetZoom = constrain(targetZoom, MIN_ZOOM, MAX_ZOOM);

  // Returning false tells the browser "I handled this scroll",
  // so the page itself doesn't scroll as well.
  return false;
}

// ---------- Place the camera so the pitch always fits ----------
// The old version only made the pitch fit when it was straight.
// Turned 45 degrees, its corners stick out further (the diagonal
// is longer than the sides), so they got cut off.
//
// The fix: imagine a ball around the whole pitch. Its radius is
// half the pitch's diagonal, so a corner can never leave the ball,
// whatever angle the pitch is turned to. If the camera is far enough
// away to see the whole ball, it always sees the whole pitch.
function fitCamera() {
  // Half the diagonal (Pythagoras: a² + b² = c²), plus 5% margin
  const radius = (Math.hypot(PITCH_LENGTH, PITCH_WIDTH) / 2) * S * 1.05;

  // Tell p5 which lens to use: field of view, the box's
  // width-to-height ratio, and the nearest/furthest things it draws.
  const aspect = width / height;
  perspective(FOV, aspect, 10, 20000);

  // FOV is the lens's UP-DOWN angle. Its left-right angle depends
  // on how wide the box is. Use whichever is smaller, so the ball
  // fits both ways.
  const fovSideways = 2 * atan(tan(FOV / 2) * aspect);
  const fov = min(FOV, fovSideways);

  // Trigonometry: how far back must the camera stand so the ball
  // just fits inside the lens's angle?
  // We save it in baseDistance; draw() places the camera there
  // every frame. (Zooming changes the lens, not this distance.)
  baseDistance = radius / sin(fov / 2);
}

// ---------- The pitch ----------
function drawPitch() {
  // 1. The grass: one flat rectangle, centred on (0, 0).
  //    push() and pop() keep the style changes inside them, so
  //    noStroke() here doesn't affect anything drawn later.
  push();
  noStroke();
  // The surface colour comes from the theme (--pitch-surface)
  fill(themeColours.pitchSurface);
  plane(PITCH_LENGTH * S, PITCH_WIDTH * S);
  pop();

  // 2. The lines.
  push();
  // Move the drawing origin from the centre of the pitch to its
  // top-left corner, so (0, 0) matches StatsBomb's (0, 0).
  // The 0.5 lifts the lines a hair above the grass. Without it the
  // lines and the grass are at exactly the same depth and the
  // computer flickers between them ("z-fighting").
  translate((-PITCH_LENGTH * S) / 2, (-PITCH_WIDTH * S) / 2, 0.5);
  noFill();
  drawPitchLines();

  // The 3D heat terrain floating above the pitch (js/heatmap.js)
  drawHeatmap();

  // 3. The players picked in the left panel. Still inside the same
  //    push/pop, so they use pitch units with (0, 0) top-left too.
  drawPlayerMarkers();
  drawBallRing(); // who's on the ball, where

  // 4. The match events: passes, shots, and (if switched on) all
  //    other actions. (Until the heatmap is built.)
  drawMatchEvents();

  pop();
}


// ---------- Match events on the pitch ----------

// Which layers are switched on. Changed by the buttons on top of
// the pitch (see setupLayerButtons).
//   heat    = the 3D hills (js/heatmap.js)
//   lines   = the flat drawings: pass arrows, foul ×, action dots,
//             shots as circles sized by xG
//             (heat and lines can be on together; at least one is on)
//   players = the player dots
//   ball    = the "On the ball" card is OPEN (with the pulsing ring
//             on the pitch); false = folded into a small pill.
//             Switched by the card's own header (setupBallCard)
//   other   = every action that isn't a pass or a shot: hidden
//             unless you reveal it
const layers = { heat: true, lines: false, players: true, ball: true, pass: true, shot: true, fouls: true, other: false };

// Card colours. Real-world colours on purpose: everyone reads a
// yellow or red card instantly, so it's the one exception to
// "colour = team" on the pitch.
const YELLOW_CARD = "#ffd400";
const RED_CARD = "#e10600";

// How far back passes, fouls, other actions (in Lines view) and cards
// are shown, in seconds of play. Older ones have faded out completely.
const RECENT_WINDOW = 120; // = the last 2 match minutes

function drawMatchEvents() {
  // Same rule everywhere: highlighted teams, then picked players
  const isShown = showFilter();

  if (layers.lines) {
    // Lines on (alone or on top of the hills). Shots are drawn as
    // xG circles here, so the hills' shot pins aren't needed.
    drawLineEvents(isShown);
  } else if (layers.shot) {
    // Hills only: passes and fouls are the hills; this only adds
    // what a hill can't say: exactly where each shot was taken
    for (const e of matchData.events) {
      if (e.type !== "Shot" || e.t > currentTime) continue;
      if (!isShown(e.side, e.player)) continue;
      drawShot(e);
    }
  }

  // Cards are markers, not events, so they get their own loop
  if (layers.fouls) drawCards(isShown);
}


// ---------- Lines view ----------
// The flat drawings from before the 3D hills.

// With nobody selected: how many of the latest passes, fouls and
// actions are drawn. Counting ACTIONS (not seconds) matters: when
// play stops (a penalty, a goal, an injury), no new actions happen,
// so the last ones simply stay on the pitch until play restarts,
// instead of fading away and leaving it empty.
const RECENT_ACTIONS = 60;

function drawLineEvents(isShown) {
  const onlySelected = selectedPlayers.size > 0;
  const last = lastEventIndex(currentTime); // the newest event so far

  // Draw the lines ON TOP of everything, hills included: switch the
  // depth test off (like for the player dots), so nothing can cover
  // them. Then simply what's drawn LAST is on top.
  const gl = drawingContext;
  gl.disable(gl.DEPTH_TEST);
  push();

  // Shots stay for the whole match (there are only 30)
  if (layers.shot) {
    for (let n = 0; n <= last; n++) {
      const e = matchData.events[n];
      if (e.type === "Shot" && isShown(e.side, e.player)) drawShotCircle(e);
    }
  }

  if (onlySelected) {
    // Players selected: ALL their actions so far. Older ones fade,
    // but only down to 130, so their whole match stays readable.
    for (let n = 0; n <= last; n++) {
      const e = matchData.events[n];
      if (!isShown(e.side, e.player)) continue;
      const age = (currentTime - e.t) / RECENT_WINDOW;
      drawLineEvent(e, map(age, 0, 1, 255, 130, true));
    }
  } else {
    // Nobody selected: walk BACKWARDS from the newest event and pick
    // the last RECENT_ACTIONS ones that have their layer switched on
    // (a pass with the Passes button off doesn't count towards 60).
    const recent = [];
    for (let n = last; n >= 0 && recent.length < RECENT_ACTIONS; n--) {
      const e = matchData.events[n];
      if (isShown(e.side, e.player) && hasLineLayer(e)) recent.push(e);
    }
    // Then draw them OLDEST first, so the newest ends up on top.
    // rank 0 = the newest (solid), the oldest = almost invisible.
    for (let rank = recent.length - 1; rank >= 0; rank--) {
      drawLineEvent(recent[rank], map(rank, 0, RECENT_ACTIONS, 255, 0));
    }
  }
  pop();
  gl.enable(gl.DEPTH_TEST); // back on for the cards drawn after
}

// Is this event drawn in the Lines view, with its button switched on?
function hasLineLayer(e) {
  if (e.type === "Pass") return layers.pass;
  if (e.type === "Foul Committed") return layers.fouls;
  if (e.type === "Shot" || e.type === "Ball Receipt*") return false;
  return layers.other;
}

// Draw one pass, foul or other action, if its layer is on.
// Returns true if something was drawn.
function drawLineEvent(e, alpha) {
  if (e.type === "Pass") {
    if (!layers.pass) return false;
    drawPass(e, alpha);
  } else if (e.type === "Foul Committed") {
    if (!layers.fouls) return false;
    drawFoul(e, alpha);
  } else if (e.type === "Shot" || e.type === "Ball Receipt*") {
    // Shots have their own loop; ball receipts are just the other end
    // of a pass (skipped, like in the hills)
    return false;
  } else {
    if (!layers.other) return false;
    drawOtherAction(e, alpha);
  }
  return true;
}

// The position in the event list of the last event at or before time
// t (-1 if none yet). The list is in time order, so we can use a
// "binary search": look in the middle, throw away the half that can't
// hold the answer, repeat. ~12 steps instead of checking all 4,334.
function lastEventIndex(t) {
  const events = matchData.events;
  let low = 0;
  let high = events.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (events[mid].t <= t) {
      found = mid; // a candidate: maybe there's a later one
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

// Set the stroke / fill to a team's colour, with a see-through
// amount. .levels gives a p5 colour as [red, green, blue, alpha].
function teamStroke(side, alpha) {
  const c = themeColours[side].levels;
  stroke(c[0], c[1], c[2], alpha);
}
function teamFill(side, alpha) {
  const c = themeColours[side].levels;
  fill(c[0], c[1], c[2], alpha);
}

// How high above the grass the lines are drawn (just above the pitch
// lines). The line drawings always lie FLAT on the pitch, straight,
// even when the 3D hills are on too: the hills are see-through, so
// the lines show through them.
const LINE_Z = 1.5;

// A straight, flat line from (x1, y1) to (x2, y2), in metres
function flatLine(x1, y1, x2, y2) {
  line(x1 * S, y1 * S, LINE_Z, x2 * S, y2 * S, LINE_Z);
}

// THE HALO. With the 3D hills on, a red pass on a red hill would
// vanish. Maps solve this with a "halo": first draw the line WIDER in
// the background colour, then the real line on top. That leaves a thin
// edge of pitch colour on both sides, so the line stands out on any
// colour underneath. Only when the hills are on: on the flat pitch the
// lines are clear already.
const HALO = 3; // how many pixels wider the halo is than the line

function teamLine(side, alpha, weight, x1, y1, x2, y2) {
  if (layers.heat) {
    haloStroke(alpha);
    strokeWeight(weight + HALO);
    flatLine(x1, y1, x2, y2);
    weight += 0.5; // and a touch thicker, to hold its own on the hills
  }
  teamStroke(side, alpha);
  strokeWeight(weight);
  flatLine(x1, y1, x2, y2);
}

// The halo colour: the pitch colour (white in Light, black in Dark),
// fading together with the line it belongs to
function haloStroke(alpha) {
  const p = themeColours.pitchSurface.levels;
  stroke(p[0], p[1], p[2], alpha);
}

// For filled shapes (arrowheads, dots, circles): a thin outline in
// the halo colour when the hills are on, no outline otherwise
function haloOutline(alpha) {
  if (layers.heat) {
    haloStroke(alpha);
    strokeWeight(1.5);
  } else {
    noStroke();
  }
}

// A pass: a thin line from where it started, ending in a small
// arrowhead pointing where the ball went
function drawPass(e, alpha) {
  // Failed passes (anything not "Complete") are drawn fainter
  if (e.outcome !== "Complete") alpha *= 0.35;

  // Skip tiny passes: too short for a clear arrow (in metres)
  const length = dist(e.px, e.py, e.pex, e.pey);
  if (length < 1) return;

  // The direction of the pass, as an angle. atan2() answers "which
  // way does this line point?" from how far it goes across (x) and
  // down (y). 0 = straight right, PI/2 = straight down...
  const angle = atan2(e.pey - e.py, e.pex - e.px);

  // The arrowhead: 1.6 m long, or less on short passes so it never
  // takes over the whole line
  const headLength = min(1.6, length * 0.4);
  const headWidth = headLength * 0.6;

  // The line stops where the arrowhead starts, so they don't overlap.
  // cos() and sin() step back from the end along the pass direction.
  const lineEndX = e.pex - cos(angle) * headLength;
  const lineEndY = e.pey - sin(angle) * headLength;

  teamLine(e.side, alpha, 1, e.px, e.py, lineEndX, lineEndY);

  // The arrowhead: a triangle drawn pointing right (towards +x),
  // then turned to the pass's angle with rotate()
  haloOutline(alpha);
  teamFill(e.side, alpha);
  push();
  translate(e.pex * S, e.pey * S, LINE_Z);
  rotate(angle);
  // tip at (0, 0) = the end of the pass; the two back corners sit
  // headLength behind it, one above and one below
  const hl = headLength * S;
  const hw = headWidth * S;
  triangle(0, 0, -hl, -hw / 2, -hl, hw / 2);
  pop();
}

// A foul: a small cross (×) where it happened, in the colour of the
// team that committed it
function drawFoul(e, alpha) {
  const r = 0.8; // half the size of the cross, in metres
  teamLine(e.side, alpha, 1.5, e.px - r, e.py - r, e.px + r, e.py + r);
  teamLine(e.side, alpha, 1.5, e.px - r, e.py + r, e.px + r, e.py - r);
}

// Any other action (carry, pressure, tackle...): a filled dot.
// Its size is in METRES (like the arrows and crosses), so it grows
// and shrinks with the pitch when you zoom. (point() with
// strokeWeight is in screen pixels: always tiny, whatever the zoom.)
const ACTION_DOT_SIZE = 1.4; // metres across

function drawOtherAction(e, alpha) {
  haloOutline(alpha);
  teamFill(e.side, alpha * 0.85);
  push();
  translate(e.px * S, e.py * S, LINE_Z);
  circle(0, 0, ACTION_DOT_SIZE * S);
  pop();
}

// A shot in Lines view: a circle where it was taken, sized by its xG
// (the chance of scoring, 0 to 1), so a big chance stands out. A thin
// line shows where the ball went. Goals get an extra ring.
function drawShotCircle(e) {
  // map(): xG 0 → 1.5 m wide, xG 0.8 (a penalty) → 6 m wide
  const size = map(e.xg, 0, 0.8, 1.5, 6, true);

  // Where the ball went
  teamLine(e.side, 120, 1, e.px, e.py, e.pex, e.pey);

  // The shot itself: filled in the team colour, see-through
  teamFill(e.side, 170);
  haloOutline(255);
  push();
  translate(e.px * S, e.py * S, LINE_Z + 0.2);
  circle(0, 0, size * S);

  // Goals: an extra ring around the circle
  if (e.outcome === "Goal") {
    noFill();
    teamStroke(e.side, 255);
    strokeWeight(1.5);
    circle(0, 0, (size + 2.5) * S);
  }
  pop();
}

// How high the ground is at a spot: on top of the hill when the
// heat layer is on, flat on the grass when it's off. Markers use
// this so they never sink into a hill or float over nothing.
function groundZ(px, py) {
  return layers.heat ? terrainZ(px, py) : 0;
}

// Cards: a small upright card at the spot of the foul it was given for
function drawCards(isShown) {
  const w = 1.6 * S; // card width
  const h = 2.3 * S; // card height
  const onlySelected = selectedPlayers.size > 0;

  for (const m of matchData.markers) {
    if (m.kind !== "card" || m.t > currentTime) continue;
    if (m.px === undefined) continue; // no position (e.g. on the bench)
    if (!isShown(m.side, m.player)) continue;

    // Fade out like passes and fouls: solid when it's just been
    // shown, gone RECENT_WINDOW (2 minutes) later. With players
    // selected, it only fades down to 130, like their other events.
    const age = (currentTime - m.t) / RECENT_WINDOW;
    const faintest = onlySelected ? 130 : 0;
    const alpha = map(age, 0, 1, 255, faintest, true);
    if (alpha <= 0) continue; // fully faded: skip it

    push();
    // Float the card 1 m above the ground at the foul's spot (the
    // top of the hill there), so it never cuts into the surface.
    // Its centre is then that height plus half the card.
    const lift = groundZ(m.px, m.py) + 1 * S;
    translate(m.px * S, m.py * S, lift + h / 2);
    // Undo the pitch's spin, so the card always faces the camera
    // (a trick called "billboarding", like a cardboard cut-out
    // that turns to follow you)
    rotateZ(-spin);
    // A flat shape lies on the grass; turn it a quarter (HALF_PI)
    // to stand it up
    rotateX(HALF_PI);
    // The card colour, made see-through by the fade
    const c = color(isRedCard(m) ? RED_CARD : YELLOW_CARD);
    c.setAlpha(alpha);
    fill(c);
    noStroke(); // no border: just the flat card colour
    // rect() draws from its top-left corner, so starting at
    // -w/2, -h/2 puts its centre on the spot.
    rect(-w / 2, -h / 2, w, h);
    pop();
  }
}

// A shot in 3D hills view: a small "pin" standing on the hill at the EXACT spot it
// was taken: a thin stem up from the surface and a dot on top, in
// the team colour. The hill under it is already taller for a
// high-xG shot (heatmap.js), so the pin only needs to mark the spot.
// Goals get a ring around the dot.
function drawShot(e) {
  const x = e.px * S;
  const y = e.py * S;
  const base = groundZ(e.px, e.py); // the top of the hill here
  const top = base + 2 * S; // the dot floats 2 m above it

  // The stem: a straight line up, so you can see exactly where
  // on the surface the shot belongs
  stroke(themeColours[e.side]);
  strokeWeight(1);
  line(x, y, base, x, y, top);

  push();
  translate(x, y, top);
  // Billboarding again (like the cards): turn the dot to face the
  // camera, so it's a round dot from every angle, never a thin line
  rotateZ(-spin);
  rotateX(HALF_PI);

  // The dot: solid team colour with a thin pitch-coloured edge, so
  // it stands out even against a hill of its own colour
  fill(themeColours[e.side]);
  stroke(themeColours.pitchSurface);
  strokeWeight(1);
  circle(0, 0, 1.4 * S);

  // Goals: an extra ring around the dot
  if (e.outcome === "Goal") {
    noFill();
    stroke(themeColours[e.side]);
    strokeWeight(1.5);
    circle(0, 0, 2.8 * S);
  }
  pop();
}

// Make the layer buttons on top of the pitch work
function setupLayerButtons() {
  for (const button of document.querySelectorAll("[data-layer]")) {
    const name = button.dataset.layer; // "pass", "shot" or "other"
    button.classList.toggle("on", layers[name]); // show the start state

    button.addEventListener("click", () => {
      layers[name] = !layers[name]; // flip: on → off, off → on
      button.classList.toggle("on", layers[name]);
    });
  }

  // The two VIEW buttons: 3D hills (layers.heat) and Lines
  // (layers.lines). Each switches on and off by itself, so you can
  // have one or both. The only rule: you can't switch off the last
  // one that's on, or the pitch would show nothing at all.
  const viewButtons = document.querySelectorAll("[data-view]");
  const showViews = () => {
    for (const b of viewButtons) b.classList.toggle("on", layers[b.dataset.view]);
  };
  for (const button of viewButtons) {
    const name = button.dataset.view; // "heat" or "lines"
    button.addEventListener("click", () => {
      const other = name === "heat" ? "lines" : "heat";
      if (layers[name] && !layers[other]) return; // the last one on: keep it
      layers[name] = !layers[name];
      showViews();
    });
  }
  showViews(); // show the start state
}


// ---------- The ball ----------
// A pulsing ring in the team colour at the spot of the latest action
// by the player on the ball (onBallEvent, in stats.js). This is a REAL
// position from the data: where that player was at that moment.
// Only while the "On the ball" card is open.
function drawBallRing() {
  if (!layers.ball) return;
  const e = onBallEvent(currentTime);
  if (!e || !highlightedTeams.has(e.side)) return;

  // The pulse: sin() swings smoothly between -1 and 1 over time, so
  // the ring breathes between 2.4 m and 3.6 m wide. millis() = how
  // many milliseconds the page has been running.
  const size = 3 + 0.6 * sin(millis() / 180);

  // Drawn on top of everything, like the dots
  const gl = drawingContext;
  gl.disable(gl.DEPTH_TEST);
  push();
  translate(e.px * S, e.py * S, 2);
  noFill();
  // First a wider ring in the pitch colour (a halo), then the team
  // colour on top: visible on the grass AND on any hill
  haloStroke(255);
  strokeWeight(5);
  circle(0, 0, size * S);
  stroke(themeColours[e.side]);
  strokeWeight(2.5);
  circle(0, 0, size * S);
  pop();
  gl.enable(gl.DEPTH_TEST);
}


// ---------- Player markers ----------
// Every player on the pitch (of the highlighted teams) is a dot,
// FIXED at their place in the team's formation (see js/lineups.js).
// No movement at all: the data doesn't record where players ran.
//   Selected players: a bigger dot with a ring.
//   Everyone else: a smaller dot.
function drawPlayerMarkers() {
  // "Players" button off? Then no dots at all
  if (!layers.players) return;

  // The dots lie flat on the pitch, so a hill could hide them. The
  // "depth test" is how the computer decides what's in front: switch
  // it OFF and whatever is drawn now simply goes on top. drawingContext
  // is the browser's own WebGL drawing tool underneath p5.
  const gl = drawingContext;
  gl.disable(gl.DEPTH_TEST);

  for (const team of teams) {
    // A team that isn't highlighted shows no markers at all
    if (!highlightedTeams.has(team.id)) continue;

    for (const player of team.players) {
      // Their formation spot now. null = not on the pitch (a sub who
      // hasn't come on yet, or a player already taken off): no dot.
      const spot = targetSpot(team, player.id, currentTime);
      if (!spot) continue;

      push();
      // Same height every frame: just above the pitch lines
      translate(spot.x * S, spot.y * S, 1);
      fill(themeColours[team.id]);
      if (selectedPlayers.has(player.id)) {
        // A ring in the pitch colour, so it stands out from the lines
        // and from a hill of its own colour, in both themes
        stroke(themeColours.pitchSurface);
        strokeWeight(1.5);
        circle(0, 0, 3.2 * S);
      } else {
        noStroke();
        circle(0, 0, 2.2 * S);
      }
      pop();
    }
  }

  // Switch the depth test back ON, or everything drawn after this
  // (shots, cards) would ignore what's in front of it too
  gl.enable(gl.DEPTH_TEST);
}

// Draws every pitch marking.
function drawPitchLines() {
  stroke(themeColours.pitchLine); // from the theme (--pitch-line)
  strokeWeight(1); // line thickness (was 2)

  // Short names, to keep the lines below readable
  const L = PITCH_LENGTH; // 105
  const W = PITCH_WIDTH; // 68
  const midX = L / 2; // halfway line
  const midY = W / 2; // middle, from touchline to touchline

  // Outline and halfway line
  pitchRect(0, 0, L, W);
  pitchLine(midX, 0, midX, W);

  // Centre circle and spot
  pitchCircle(midX, midY, CIRCLE_RADIUS);
  pitchSpot(midX, midY);

  // Boxes are centred across the pitch: they start half their
  // width above the middle line.
  const penaltyTop = midY - PENALTY_WIDTH / 2;
  const sixTop = midY - SIX_WIDTH / 2;
  const goalTop = midY - GOAL_WIDTH / 2;

  // Left end: penalty box, six-yard box, spot, arc, goal
  pitchRect(0, penaltyTop, PENALTY_DEPTH, PENALTY_WIDTH);
  pitchRect(0, sixTop, SIX_DEPTH, SIX_WIDTH);
  pitchSpot(SPOT_DIST, midY);
  pitchArc(SPOT_DIST, midY, CIRCLE_RADIUS, -ARC_ANGLE, ARC_ANGLE);
  pitchRect(-GOAL_DEPTH, goalTop, GOAL_DEPTH, GOAL_WIDTH);

  // Right end: the same, mirrored (measured back from L)
  pitchRect(L - PENALTY_DEPTH, penaltyTop, PENALTY_DEPTH, PENALTY_WIDTH);
  pitchRect(L - SIX_DEPTH, sixTop, SIX_DEPTH, SIX_WIDTH);
  pitchSpot(L - SPOT_DIST, midY);
  pitchArc(L - SPOT_DIST, midY, CIRCLE_RADIUS, PI - ARC_ANGLE, PI + ARC_ANGLE);
  pitchRect(L, goalTop, GOAL_DEPTH, GOAL_WIDTH);
}

// ---------- Helpers: draw shapes using pitch units ----------
// These let us write pitch measurements (like 18 for the penalty
// box) and multiply by S in one place, instead of everywhere.

function pitchRect(x, y, w, h) {
  rect(x * S, y * S, w * S, h * S);
}

function pitchLine(x1, y1, x2, y2) {
  line(x1 * S, y1 * S, x2 * S, y2 * S);
}

// In 3D, a computer can't draw a real curve. It fakes one with lots
// of short straight pieces. Too few pieces and you see the corners.
//
// p5's own circle() and arc() use only 25 pieces in 3D, and refuse
// to draw an OUTLINE at all if you ask for more than 50 (they just
// disappear!). So we draw our curves ourselves, point by point.
//
// CURVE_DETAIL = how many pieces a FULL circle gets. More = smoother.
const CURVE_DETAIL = 120;

function pitchCircle(x, y, radius) {
  // A circle is just an arc that goes all the way round
  pitchArc(x, y, radius, 0, TWO_PI);
}

function pitchArc(x, y, radius, start, stop) {
  // Shorter arcs need fewer pieces: a third of a circle gets a third
  // of CURVE_DETAIL. ceil() rounds up to a whole number.
  const pieces = ceil((CURVE_DETAIL * (stop - start)) / TWO_PI);

  // beginShape() ... endShape() joins every vertex() in between with
  // straight lines, like connect-the-dots.
  beginShape();
  for (let i = 0; i <= pieces; i++) {
    // Walk from the start angle to the stop angle in equal steps
    const angle = start + (stop - start) * (i / pieces);
    // The classic circle formula: cos() gives how far right,
    // sin() gives how far down, for any angle.
    vertex((x + cos(angle) * radius) * S, (y + sin(angle) * radius) * S);
  }
  endShape();
}

function pitchSpot(x, y) {
  push();
  strokeWeight(4); // a thick point looks like a dot (was 6)
  point(x * S, y * S);
  pop();
}

// ---------- Themes ----------

// Copy the theme's colours from the CSS into p5.
// getComputedStyle() asks the browser "what values does this element
// have right now?", including our --variables. They come back as
// text like " #e0e0e3", so .trim() cuts off the spaces and p5's
// color() turns the text into a colour p5 can draw with.
function readThemeColours() {
  const css = getComputedStyle(document.body);
  const cssColour = (name) => color(css.getPropertyValue(name).trim());

  themeColours.pitchSurface = cssColour("--pitch-surface");
  themeColours.pitchLine = cssColour("--pitch-line");
  // Team colours for the data (player markers and action dots).
  // Separate from --home/--away, which colour the panels.
  themeColours.home = cssColour("--data-home");
  themeColours.away = cssColour("--data-away");
  // The 5 heat colours (--heat-1..5). Not used by the hills any more
  // (they use the team colours, see js/heatmap.js); kept for now.
  themeColours.heat = [1, 2, 3, 4, 5].map((n) => cssColour("--heat-" + n));
}

// Make the theme buttons in the top bar work.
function setupThemeSwitch() {
  const buttons = document.querySelectorAll("[data-theme-choice]");

  // Use the theme saved last time, if there is one. localStorage is
  // a small memory the browser keeps for this page, even after you
  // reload, so your choice sticks while you're editing the code.
  // We only use it if that theme still has a button, so a theme
  // you've switched off can't come back from the browser's memory.
  const saved = localStorage.getItem("pulse-theme");
  const available = [...buttons].map((b) => b.dataset.themeChoice);
  if (available.includes(saved)) document.body.dataset.theme = saved;

  // Light up the button of the theme that's on now
  function markActive() {
    for (const b of buttons) {
      b.classList.toggle("active", b.dataset.themeChoice === document.body.dataset.theme);
    }
  }
  markActive();

  for (const button of buttons) {
    button.addEventListener("click", () => {
      // Changing this one attribute swaps every CSS variable at once
      document.body.dataset.theme = button.dataset.themeChoice;
      localStorage.setItem("pulse-theme", button.dataset.themeChoice);
      markActive();
      // The CSS changed, so the pitch needs the new colours too
      readThemeColours();
      // ...and the team tabs and scoreboard need the right badge version
      buildTeamTabs();
      fillScoreCrests();
    });
  }
}


// (Window resizing is handled by the ResizeObserver in setup():
// when the window changes size, the box does too, and the watcher
// sees it.)
