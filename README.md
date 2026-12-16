# Random Adventure

*A turn-based dungeon crawler with three worlds, small decks, and a dungeon you can replay from a seed.*

<p align="center">
  <img src="public/assets/sluice-below/governor.png" width="300" alt="The bronze Flow Regulator, with a ceramic face set into a turbine ring">
</p>

The guard is about to strike. You have two energy left. You could raise your shield, cut through his armor, or take the hit and finish him before his allies act. Look past the fight, too. Every room you discover can raise the threat, and the next side passage might hold a medic, a trap, or the clue that changes the finale.

Choose a starter deck, follow rumors into uncharted rooms, and make room for the cards you want to draw again. Enemies show their intentions before acting. Equipment and card choices carry into the next fight, and the browser saves your expedition as you go.

## Three expeditions

| Expedition | What awaits |
| --- | --- |
| **Beneath the Iron Keep** · *Pod żelazną twierdzą* | Follow a prisoner's lead to a hidden key, work your way around the garrison, and decide whether to risk a detour for a seal that can weaken the Warden. |
| **Heart of the Mycelium** · *Serce Grzybni* | Follow the pulse of a buried network. Sporelings poison you, caretakers keep wounded foes alive, and the order in which you deal with them matters. |
| **When the Pumps Stopped** · *Gdy stanęły pompy* | Descend into a flooded district's pumping station. Across four chapters, trace the order that shut the district's gates, then choose where to send the water. Your decision changes the fight with the Flow Regulator and the epilogue. |

## Play locally

From the repository root, run the following commands. The project was tested with Node.js 22.22.3.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. The game interface is in Polish. Pick an expedition under **Menu → Nowa wyprawa**, select a starter deck, and click a neighboring room to move. Press **M** for the combat reference. Drag to pan the map, use **+** and **−** to zoom, and refresh the page to resume your browser's save.

## Behind the dungeon

- **One engine for the browser and the bots.** A pure TypeScript engine takes commands and returns the next state. React renders the player-facing view, Zustand stores the local save, and Node runs simulations through the same engine.
- **A generated map with authored milestones.** Each seed lays out a main route and side passages. Worlds can place story chapters along that route, and the validator checks their order and reachability. Expeditions are defined in [`adventures/`](adventures/).
- **Two seeds and a command history.** Map generation and combat use independent random streams. The same configuration, seeds, and commands reproduce an expedition, including enemy actions and card draws.

### Replay an expedition

This simulation reproduces a recorded victory in **When the Pumps Stopped**. Its log records every action through the final fight.

```sh
npm run adventure:simulate -- adventures/sluice-below.json \
  --map 1280785754 --combat 2784433632 --bot 17 --strategy balanced
```

[Recorded replay](reports/sluice-below/example-win.jsonl) · [Balance report](reports/sluice-below/balance-report.json)

### Test and validate

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm run adventure:validate -- adventures/sluice-below.json 10000
npm run adventure:prepare -- adventures/sluice-below.json --output reports/sluice-below
```

[Game rules](docs/GAME_RULES.md) · [Architecture](docs/ARCHITECTURE.md) · [World generation](docs/GENERATION_RULES.md) · [Simulation and balance](docs/BALANCE_RULES.md) · [Art direction](docs/ART_DIRECTION.md) · [Roadmap](ROADMAP.md) · [Project status](docs/PROJECT_STATUS.md) · [Playtest notes](docs/PLAYTEST.md)
