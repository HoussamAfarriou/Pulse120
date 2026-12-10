# Pulse 120: data source evaluation

**Question:** where to get match data that is free, available and complete enough for a 3D pitch heatmap with an interactive match timeline. It does not need to be current. **One match** is enough for the proof of concept, so the work can focus on UI and UX.

**Evaluated:** 25 November 2026, from the READMEs, licenses, file lists and downloaded samples. Figures describe **only the sample matches**, not the whole datasets. Licence notes are a reading of the terms, not legal advice.

## 1. Recommendation

**Use StatsBomb open data (the Hudl repository) with the 2022 World Cup final, Argentina v France** (match `3869685`).

**Concept (clarified):** a 2D playing field on which match **actions** form a topography, explored with a timeline. StatsBomb is the best fit among the three for this: it records exactly these actions, and only `x` and `y` are needed. See section 6 for the suggested approach and [`starter-data/`](./starter-data/) for a ready-to-use dataset.

- Detailed events with location, time, team and, for most, player
- 3–3 after extra time, then penalties: a good test for a timeline up to minute 120
- Includes "360" data: positions of visible players at many events (not needed for the action topography)
- Small files (3.6 MB events, 8.6 MB for 360)

**Main limitation:** these are **events, not continuous tracking**. A heatmap shows **where actions happened**, not where players spent their time. Label it that way in the interface.

**Main condition:** the licence **does not allow redistributing the data** and does not allow commercial use (see section 7).

Only if the concept changes to **player movement** would SkillCorner be the better choice, with a lesser-known match without extra time.

## 2. Correction: the Hudl repository is not just results

It is StatsBomb's open data. `data/matches/` and `competitions.json` hold pairings and results, which is probably what was seen first. The detail is in other folders:

| Folder | Content | Files in repository |
|---|---|---|
| `data/matches/` | Pairings and results per competition and season | 80 |
| `data/events/` | **All events of a match**, one file per match ID | 4,235 |
| `data/lineups/` | Squads, positions, substitution times, cards | 4,235 |
| `data/three-sixty/` | Visible player positions, selected matches | 426 |

To find a match: `competitions.json` → `matches/<competition>/<season>.json` → `match_id` → `events/<match_id>.json`.

## 3. Comparison

| | StatsBomb (Hudl) | Wyscout (koenvo) | SkillCorner |
|---|---|---|---|
| Data type | Events, plus 360 snapshots | Events | **Tracking** 10 times per second, plus derived events |
| Coverage | 80 competition-seasons listed | 2017/18 top five leagues, World Cup 2018, Euro 2016 | 10 A-League matches, 2024/25 |
| Sample match | Croatia v England 2018; Argentina v France 2022 | Croatia v England 2018 | Auckland v Newcastle, Nov 2024 |
| Extra time in sample | Yes | Yes | No (league match) |
| Events in sample | 4,165 and 4,407 | 1,964 | 5,115 rows of derived events |
| Player positions | Event location; 360 for some matches | Event start and end | All 22, every tracked frame |
| Ball height | Shot end point only; passes have 3 height classes | None found | **In every tracked frame** |
| Coordinates | 120 × 80 units | 0–100 %, whole numbers | Metres, origin at centre (104 × 68 pitch) |
| Licence | Own user agreement, restrictive | CC BY 4.0 according to README | MIT licence in repository |
| Sample size | 3.3–3.6 MB events | 0.6 MB | 96 MB tracking |
| Fit for this project | **Best** | Backup | Best for movement |

## 4. Findings per source

### StatsBomb

**Strengths**

- Event types include pass (with end point), carry, pressure, shot, duel, dribble, foul, substitution and more.
- 98.5 % and 98.8 % of events have a location. Nearly all of these have a player.
- All shots have an expected goals value (`statsbomb_xg`), and passes have an end point.
- `under_pressure`, `possession` and `play_pattern` allow further filters.
- Goals from the events add up to the real results (2–1, and 3–3 without the shootout).
- Lineups include positions with start and end times.

**360 data (2022 final)**

- 3,683 snapshots, all linked to an event by ID, covering 83.6 % of events.
- 1 to 21 players per snapshot, 16.7 on average, within a `visible_area`.
- Players are marked only as teammate, actor or goalkeeper. They have **no player ID**, so this cannot produce a player's movement heatmap.

**Problems found**

- In the 2022 final, **one "Ball Receipt" event in the second half and one in the first period of extra time are stamped at the start of the period** but listed near its end. Detect and drop or fix them. The other sample has no such case.
- Only shot end points have a height (`z`), and not all of them: 30 of 38 in the final.

**Density** (Croatia v England): a player has a median of 145 located events (from 6 to 266). That works for a whole match, but a single player in a short time window will look sparse.

### Wyscout

The koenvo repository is a converted copy of the public dataset by Pappalardo et al. It was last pushed in December 2023.

**Strengths**

- 1,941 match files, according to the repository's file list and index.
- The README states **CC BY 4.0**, which allows sharing and adapting with attribution. The repository has no separate licence file, so cite the [original dataset](https://figshare.com/collections/Soccer_match_event_dataset/4415000/2) and check its terms.
- Agrees well with StatsBomb on the same match: 33 shots in both; 1,043 passes plus 149 free-kick-type events (including throw-ins and corners) against 1,193 StatsBomb passes. The three goals are within 4 seconds of each other. Similar totals do not mean that every event matches.

**Weaknesses (sample match)**

- Less than half as many events as StatsBomb. No carry or pressure event types. Median of 72 events per player.
- **No usable shot end positions:** all 33 shots end at `(0, 0)` or `(100, 100)`.
- No substitution events or substitution times found in the processed file. The original match files in `raw_data/` were not checked.
- Player names contain literal escape codes (`Š. Vrsaljko` instead of `Š. Vrsaljko`) and need decoding.

"A lot of data" applies to the **number of matches**. For one match, StatsBomb is richer.

### SkillCorner

Tracking data generated from broadcast video.

**Strengths**

- 22 players and the ball in every frame that has data, with ball height (`z`).
- True **positional** heatmaps, player trails, team shape and animation.
- Player data covers **98.2 % of the time the ball is in play** (according to the phases-of-play file) in the sample.
- Also includes possession, phases of play, and rows for possessions, passing options, runs and pressure.
- 3D body pose exists for two matches (very large files, hosted on Hugging Face; not downloaded).

**Weaknesses**

- **40.7 % of player positions are extrapolated**, meaning estimated while the player was not detected (`is_detected: false`). The ball is detected in about 82 % of frames with data.
- 73.6 % of all frames have player data. Most missing time is when the ball is out of play.
- The README says about 97 % of player identities are accurate and recommends smoothing speed and acceleration.
- Event coordinates need adjusting according to the README.
- Not a classic event feed: no simple list of goals was found in the event file. The match file has the final score and goal counts per player.
- The tracking file is large for a web page and needs preprocessing, such as fewer frames per second.
- Tracking is stored in Git LFS. A normal raw download returns only a small pointer file; `fetch-samples.sh` uses the correct URL.

## 5. What this means for the visualisation

### "3D" can mean different things

The field is 2D and the topography can be drawn as flat contour lines. A tilted 3D view is an option.

| Idea | Data needed | Possible with |
|---|---|---|
| 3D pitch with heat as height (surface or bars) | x, y | **All three** |
| Shot paths in 3D | Shot start and end with height | StatsBomb (start and end point only; the curve would be invented) |
| Real ball flight | Height over time | SkillCorner |
| 3D players with body pose | Joint positions | SkillCorner, two matches |

The first option works with the recommended data.

### Direction of play

| Source | Observed or documented |
|---|---|
| StatsBomb | Shots by both teams lie near `x = 120` in each half checked: each team's events are given **attacking towards increasing x** |
| Wyscout | Same pattern, towards `x = 100` |
| SkillCorner | Real pitch directions; `home_team_side` gives the home side's direction per period |

To show **both StatsBomb teams on one pitch**, mirror one team: `x → 120 − x`, `y → 80 − y`. In the final, both teams' left backs and left wingers have small average `y` values (about 9 to 13). So with a team attacking to the right, `y = 0` is the **top** of the pitch, as on a p5.js canvas.

For a pitch in metres, scale StatsBomb with `x × 105 / 120` and `y × 68 / 80`. This assumes a 105 × 68 m pitch.

### Timeline

- **Do not use the match minute alone.** The first half runs past 45:00, and the second half starts again at 45:00. In the 2022 final the first half reaches about 52:34. The same applies to extra time.
- Use `period` and the time within the period (`timestamp`), then join the periods into one axis.
- Sort by `period` and `index`, after handling the two misplaced events.
- The 2022 final is **much longer than 120 minutes** with stoppage time: roughly 141 minutes across four periods.
- The shootout is `period` 5. Show it separately and keep it out of heatmaps and the score.
- For goals, count shots with outcome `Goal` plus `Own Goal For` events.

### Heatmap design

- Let the user choose **which events count**. Passes, ball receipts and carries often describe the same move, so adding them all weights it several times.
- Events per 5 minutes for both teams are roughly 150 on average in the final. For short windows, consider a minimum window length, a rolling window or fading older events.
- Useful filters: team, player, event type, period, under pressure.
- Show how many events are behind the current picture.

## 6. Suggested approach: actions as topography

The height of the terrain shows **how many actions happened in each area**.

### Layers

| Action in the final (without shootout) | Events | What the terrain shows |
|---|---|---|
| Passes | 1,263 | Where passes start, or where they are aimed (end points) |
| Carries | 940 | Where players move with the ball |
| Pressure | 361 | Where a team presses |
| Shots | 30 | Too few for terrain in short periods; better as markers |

- Filter by team, player, period or "under pressure".
- Six goals during play, extra time and changes in momentum give people something to explore on the timeline. Keep the shootout separate.
- The 360 data is not needed. The event file is enough, plus lineups for names and numbers.

### Making the terrain meaningful

1. **Smooth the actions:** count them on a grid and blur it, or use kernel density estimation. Too much smoothing hides detail; too little creates isolated spikes.
2. **Keep the height scale fixed:** for each layer and window length, one height should always mean the same number of actions. If every view is scaled to its own highest peak, quiet and busy spells can look equally intense.
3. **Use a rolling time window:** try 10 minutes. Passes, carries and pressure together average roughly 180 events for both teams in that time. One team or player has fewer. Show the event count.
4. **Choose layers deliberately:** a pass, its receipt and the following carry can describe one move. Start without ball receipts and let people switch between action types.
5. **Compare teams clearly:** mirror one team so the teams attack in opposite directions. Then try separate surfaces, or a **difference map** in which peaks show more recorded actions by one team and valleys more by the other. A difference in actions does not by itself mean that a team is dominating.

### First prototype

1. **One team's passes as contour lines with a time slider.**
2. Once that reads clearly, add other action types and the second team.
3. Then test whether a tilted 3D view is easier to understand than flat contours.

For a publicly shareable web version without StatsBomb's restrictions, **Wyscout is the fallback**, with less detail, its own attribution requirement and a different match (it does not cover the 2022 final).

## 7. Licences and publishing

### StatsBomb

From the user agreement (version of 8 September 2023, saved as `samples/statsbomb/LICENSE.pdf`):

- **No** distributing, reproducing or editing the data for third parties.
- **No** commercial use of the data or analysis derived from it.
- Published analysis must show the **StatsBomb logo**; the README also asks to name StatsBomb as the source ([media pack](https://statsbomb.com/media-pack/)).
- StatsBomb asks users to register with name and email.
- Access can be withdrawn without warning.

In practice:

- **Do not commit** the data, or files derived from it that still contain the data, to any repository. Everyone downloads their own copy.
- Showing the visualisation in class or a portfolio, with logo and source, appears to fit the purpose of sharing analysis.
- **A public interactive web version needs care.** Shipping the data with it would be redistribution. Loading it in the browser from the official repository avoids hosting a copy, but the agreement does not clearly say whether that is allowed. Ask StatsBomb before publishing.

### Others

- **Wyscout:** CC BY 4.0 according to the README. Attribution required; commercial use allowed by that licence.
- **SkillCorner:** MIT licence in the repository; the README asks to credit SkillCorner. The separately hosted body pose data was not checked.

Player names are data about real people in all three. Use them in the context of the match.

## 8. Starter data and samples

### Starter data

[`starter-data/`](./starter-data/) creates one cleaned JSON file of the 2022 final: open `get-data.html` and click the button. It downloads the source directly from StatsBomb, so **share the tool, not the data**. The output format is described in its [README](./starter-data/README.md).

In the tested output: 4,334 events with positions in four periods (141.4 minutes of play), 30 shots, markers for 6 goals, 13 substitutions and 7 cards, a 3–3 score, and 8 shootout attempts kept separately. Two misplaced events are removed.

### Evaluation samples

Only needed to repeat the comparison of the three sources.

```sh
./fetch-samples.sh
```

This downloads about 118 MB into `samples/`, which is **ignored by git**.

```
samples/
├── statsbomb/    events, lineups (both matches), 360 (final), match lists, licence
├── wyscout/      2058015.json (Croatia v England)
└── skillcorner/  match 1886347: info, tracking, events, phases, licence
```

## 9. Next steps

1. Create the starter data and load it in p5.js.
2. Draw one team's passes as points and compare a few with the match (goals, attacking direction).
3. Turn the points into a density grid, then into contour lines.
4. Add the time slider with a rolling window and a fixed height scale.
5. Add timeline markers for goals, substitutions and cards.
6. Add layers, the second team and the comparison view.
7. Try a tilted 3D view (for example with p5.js `WEBGL`).
8. Test with users: can they find a turning point of the match?

**Not checked:** other matches in each dataset, the accuracy of individual event locations, the original Wyscout files, StatsBomb's logo rules in detail and performance in a browser.
