# Merge Factory · OctoWorks

**Mine issues. Automate the chaos. Ship something.**

A tongue-in-cheek, top-down automation game about turning the GitHub backlog into
actual releases. Merge Factory is the logistics core; OctoWorks is its integrated
Copilot robot workshop. One game, one static site, one browser-local save.

## Play locally

Requires Python 3 to serve the static files. No install or build step is needed.

```sh
python3 -m http.server 4173
```

Open <http://localhost:4173>. Use a web server rather than opening `index.html`
directly because the game uses native JavaScript modules. Modern desktop and
mobile browsers are supported. Desktop provides the most room to build; on touch
screens, drag the floor with **Inspect** selected to explore.

## The factory

The starter production line is already connected:

**Issue miner → coding station → review gate → CI runner → release launcher**

Machines occupy one tile and output to the neighboring tile in their arrow's
direction. Belts can carry any work item. Other machines accept only their
expected input stage, from any adjacent side. Work backs up rather than vanishing
if the next tile is missing, full, or incompatible.

- Select a machine from the toolkit, then click an empty tile to build it.
- Drag to lay multiple belts; rotate their output to make corners.
- Inspect machines to rotate or upgrade them. Each upgrade adds 30% base speed.
- Remove empty machines for a 75% refund. Workshops housing bots, or needed to
  retain enough shared bot bays, cannot be removed.
- Every release earns **45 credits and 2 research points**.
- After release 3, bugs can block production; after release 8, merge conflicts
  can too. Inspect amber machines for a **free manual fix**, or automate fixes
  with specialist bots.

Ship **30 releases with three different bot specializations deployed** to finish
the four-milestone roadmap. Production continues afterward as a sandbox.
Milestone rewards are automatic and can be earned in any order.

## OctoWorks

Open the workshop from the factory floor or the bottom navigation. Build bots in
free workshop bays, then **Deploy** them; fabrication does not deploy automatically.

| Bot        | Factory job                                                                         |
| ---------- | ----------------------------------------------------------------------------------- |
| Courier    | Carries stalled output directly to an empty next-stage machine, bridging belt gaps. |
| Hotfix     | Finds bugs and fixes them before they hold up production.                           |
| Peacemaker | Automatically resolves merge conflicts.                                             |
| LooksGood  | Stands beside a review gate and accelerates review.                                 |

Recall bots before upgrading them in the workshop. Upgrades improve movement
speed and specialist work speed. A carrying Courier must finish its delivery
before recall. Each workshop starts with two bays; workshop upgrades and capacity
research add more. Capacity is shared across the factory, with a 64-bot limit.
Recycle a docked bot for a 75% refund to free a bay for a different specialization.
Bots navigate around machines; keep walkable access to their jobs.

The **single research tree** unlocks bot specializations, workshop capacity,
faster belts, and production overclocking. Everything uses the same release
milestones, credits, and research points.

## Controls

| Input                            | Action                                                |
| -------------------------------- | ----------------------------------------------------- |
| `1`–`7`                          | Select a build tool                                   |
| `R`                              | Rotate the next placement's output                    |
| `Esc`                            | Select Inspect / close an open panel                  |
| `X`                              | Select Remove                                         |
| Arrow keys, then `Enter`         | Move the keyboard floor cursor, then place or inspect |
| `Space`                          | Pause / resume                                        |
| Scroll / zoom buttons            | Zoom                                                  |
| Right-drag, or drag with Inspect | Pan                                                   |
| `⌖`                              | Recenter the factory; touch uses a closer view        |
| `1×` button                      | Cycle 1× / 2× / 3× simulation speed                   |

The field guide and save/settings panel pause production. Workshop, research,
and milestone panels leave the factory running.

## Saves and privacy

The whole game is autosaved every five seconds and after player actions to the
single `merge-factory-octoworks-v1` localStorage key. There are no accounts,
analytics, external fonts, game servers, or runtime network dependencies.
Closing or hiding the tab suspends the simulation. No offline production or
penalties are applied.

Use **Settings → Export save** for a portable JSON backup. **Import save**
validates the file before replacing the current factory. An unreadable existing
save is preserved and protected from autosave until you import a replacement or
explicitly start over; you can export the original for recovery. If browser
storage is unavailable, the game reports it and remains playable, but you must
export a backup before leaving.

## GitHub Pages

1. In the repository's **Settings → Pages**, choose **GitHub Actions** as the
   build/deployment source.
2. Push or merge to `main`, or run **Deploy Merge Factory** manually from Actions.
3. The workflow runs the simulation tests and publishes this static site.

All site paths are relative, so hosting under a repository subpath works without
configuration. If the repository's default branch is renamed, update the branch
filter in `.github/workflows/pages.yml`.

## Development

Node.js 22+ is needed only for tests:

```sh
npm test
```

`model.js` contains the deterministic simulation, economy, routing, bots,
progression, and save validation. `game.js` handles the canvas renderer, input,
panels, and local saves. `style.css` provides the responsive application UI.
There are no runtime or development dependencies required by the committed game.

## Generated artwork

All machine, conveyor, package, workshop, and robot artwork comes from the
Copilot image-generation tool. `assets/factory-atlas.png` is the generated
transparent 4-column × 3-row sprite atlas, used without external image requests.
The floor grid, placement outlines, direction arrows, and controls are functional
interface primitives, not illustrated game assets.

Atlas cells, left-to-right:

1. Issue miner, coding station, review gate, CI runner.
2. Release launcher, conveyor belt, OctoWorks workshop, work package.
3. Courier, Hotfix, Peacemaker, LooksGood.

This is an unofficial fan-made game, not a GitHub product. “LGTM” does not
constitute a warranty.
