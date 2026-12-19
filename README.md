# Random Adventure

*A turn-based dungeon crawler with small decks and a dungeon you can replay from recorded commands.*

<p align="center">
  <img src="public/assets/sluice-below/governor.png" width="300" alt="The bronze Flow Regulator, with a ceramic face set into a turbine ring">
</p>

The guard is about to strike. You have two energy left. You could raise your shield, cut through his armor, or take the hit and finish him before his allies act. Look past the fight, too. Every room you discover can raise the threat, and the next side passage might hold a medic, a trap, or the clue that changes the finale.

Choose a starter deck, follow rumors into uncharted rooms, and make room for the cards you want to draw again. Enemies show their intentions before acting. Equipment and card choices carry into the next fight, and the browser saves your expedition as you go.

## When the Pumps Stopped · Gdy stanęły pompy

Descend into a flooded district's pumping station. Six chapters and several routes take you from the night shift's first report to the Flow Regulator. Rescue jobs count moves, and your choices about the water, the crew and your equipment change the finale.

## The Bells of Black Pine Wood · Dzwony Czarnego Boru

Follow the missing villagers into a haunted wood and find out why the bells of an abandoned abbey know their names. Take the old road for equipment or cross the woods to seek help against the curse. Three starting decks and permanent energy upgrades support different approaches to the final fight.

## Play locally

From the repository root, run the following commands. The project was tested with Node.js 22.22.3.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. The game interface is in Polish. Start under **Menu → Nowa wyprawa**, select a starter deck, and click a neighboring room to move. Press **M** for the combat reference. Drag to pan the map, use **+** and **−** to zoom, and refresh the page to resume your browser's save.

## Balance Lab

Run `npm run balance-lab` and open [localhost:4174](http://127.0.0.1:4174) to browse local simulation reports. [Report formats and verification](docs/BALANCE_LAB.md)

## Behind the dungeon

- **One engine for the browser and the bots.** A pure TypeScript engine takes commands and returns the next state. React renders the player-facing view, Zustand stores the local save, and Node runs simulations through the same engine.
- **A generated map with authored milestones.** Each seed lays out a main route and side passages. Worlds can place story chapters along that route, and the validator checks their order and reachability. Expeditions are defined in [`adventures/`](adventures/).
- **Two seeds and a command history.** Map generation and combat use independent random streams. The same configuration, seeds, and commands reproduce an expedition, including enemy actions and card draws.

### Replay an expedition

Record one simulation, then replay its commands through the shared engine. Omit `--step` to replay the full file.

```sh
npm run adventure:simulate -- adventures/sluice-below.json \
  --map 1280785754 --combat 2784433632 --bot 17 --strategy balanced --record /tmp/pumps-replay.json
npm run adventure:replay -- /tmp/pumps-replay.json --step 10
```

The game menu can also record and download the actions you take from the current position. [Replay format and diagnostics](docs/BALANCE_RULES.md#odtwarzanie-komend) · [Historical v1 report](reports/sluice-below/balance-report.json)

### Test and validate

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run adventure:validate -- adventures/sluice-below.json 10000
npm run adventure:prepare -- adventures/sluice-below.json --output reports/sluice-below
```

[Game rules](docs/GAME_RULES.md) · [Architecture](docs/ARCHITECTURE.md) · [World generation](docs/GENERATION_RULES.md) · [Simulation and balance](docs/BALANCE_RULES.md) · [Art direction](docs/ART_DIRECTION.md) · [Development requirements](docs/REQUIREMENTS.md) · [Repository audit](docs/AUDIT.md) · [Roadmap](ROADMAP.md) · [Project status](docs/PROJECT_STATUS.md) · [Playtest notes](docs/PLAYTEST.md)
