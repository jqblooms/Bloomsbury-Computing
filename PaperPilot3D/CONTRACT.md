# PaperPilot3D (Paper Pilot 3D): embed contract

Folder: `PaperPilot3D/` (entry `PaperPilot3D/index.html`). The party server's Paper Pilot 3D (mp4party `pp3d.html`,
`js/pp3d.js`, `js/pp3d/*.js`, `LobbyPaperPilot.cs`) as a single-player site game, the way `BridgeBuilder3D/` is Data
Bridge 3D. No server, no ghosts, no host screen.

## Embed

`PaperPilot3D/index.html?embed=1&set=<setId>&goal=<n>&bcv=<build>`

- `set`: the default topic (any set in shared/exam-game-questions.json). `goal`: flights whose question was answered
  (default 3) before `BC_APP_RESULT` says complete.
- Reports `TT_CONTENT_HEIGHT` (640) and `BC_APP_RESULT` (`questionId: paper-pilot-3d-<setId>`, colons as dashes) after
  each question. Learn mode never sends it.
- Full screen button: sends `BC_APP_FULLSCREEN` to the parent and follows `BC_APP_FULLSCREEN_STATE`.
- `bcv` goes on every script and style URL; the import map gives every module (and three.js) its `?v=` too.
- `examStub=1`: the ExamGame stub (local tests, nothing recorded). Standalone pages use it by themselves.

## Files

- `core/`: copies of the 2D game's logic (Desktop\Paper Pilot\js: physics, world, data, missions, audio; classic scripts
  on `window.PP`). Copy them again after a balance change; never edit them here.
- `js/pp3d/`: copies of the party server's scenery, plane, air, hud and shop modules. Changed here: the shop's CSS (site
  theme), nothing else. `pp3d.css` is the party server's class list on the site theme.
- `js/main.js`: the glue (pp3d.js without the websocket, ghosts and host) plus the server rules. `js/bank.js`: start
  screen, the question, the lesson result.
- Shared, never copied: `../BridgeBuilder3D/lib/three.module.min.js`, `../BridgeBuilder/style.css` (bb- card and
  question styles), `../shared/` exam-game-client, answer-box, exam-question, exam-help, bc-clicker, bc-theme.css.

## Rules (LobbyPaperPilot.cs)

- Shop: buys the next level of an upgrade at the cost in core/data.js, only in the shop.
- Flight physics runs at 2x game speed (as the 2D game). A flight's coins are `PP.data.coinsFor` plus mission rewards
  (`PP.missions.check`), at most 1500, and wait as pending.
- The question (one Exam Game question, `ExamGame.next`, no repeats until the set is used up): try 1 pays
  pending x marks / max; a second try (when the marker allows it) pays half of what was missed; Skip loses the pending
  coins; after a mark, Stop keeps what was banked. Play: I need help after a mistake. Learn: worked example, free AI
  help, Try a new question (it pays what is left), as Data Bridge 3D.
- A flight with 0 coins goes straight back to the shop. A reload during a flight flies it again.
- Saves per topic under `bc-paperpilot3d-v1:` (`game:`, `learn:`, `done:`, `mode`). Saved on every change, never on a
  timer.
- Game logic runs on `requestAnimationFrame`, and on a 50 ms timer when frames stop (hidden iframe); nothing moves while
  the page is hidden or 0x0.
- Keys: Space or the mouse pulls the catapult (and runs the motor), W and S tilt, Esc or P pause, Enter continues. Shop:
  1 to 6 buy, arrows or W A S D move, Enter or Space press, F flies. PageUp and PageDown are left to the classroom clicker.

## Testing hook

`window.__paperPilot3d`: `mode`, `G` (the save is `G.S`), `launchNow(power, angle)`, `endFlight()`,
`continueResults()`, `goShop()`, `goLaunch()`.
