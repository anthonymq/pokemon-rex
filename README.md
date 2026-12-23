# Gotta Ship 'Em All

**A Pokedex for [Rex](https://www.superlogical.com/rex/docs). Your coding agents' work trains your Pokemon party, every project gets a mascot, and finishing work is how you fill the Pokedex.**

![A one-minute tour: partners, XP, an evolution, a wild Snorlax, the Kanto Dex and the trainer card](docs/demo.gif)

Claude Code is porting a town map. Codex is fixing a step counter. Beside them, in a red Kanto Pokedex, Pikachu and Eevee play their Black/White animations while they work.

Then a task finishes. XP lands. Charmander hits Lv 16 and evolves on its own. And sometimes a wild Snorlax shows up in the tall grass, waiting for you to finish what you're doing.

---

## What happens while you work

| When | What you see |
| --- | --- |
| An agent starts in a project | The project gets a mascot from your Pokedex. While you have fewer Pokemon than projects, it's a new helper, caught on the spot. |
| An agent is working | Its mascot plays its animation, frame by frame, on its tile in the sidebar. |
| An agent sends out sub-agents | They join its party: busy ones show as small portraits on its tile, `a` lists them all. |
| A new day starts | The **trainer's log** opens once with your last work day: turns, time, XP, quests, streak, wild Pokemon, your lead's progress and that day's catches. |
| An agent finishes a task | **10 XP, +5 per minute it ran, up to 50**, to your party's lead. Level-ups, then evolutions at the real Gen 1 levels. |
| The turn made a commit | **+20 XP.** |
| An agent is waiting on you | It jumps to the top under **NEEDS YOU**, in amber, blinking `!`. Answer within 2 minutes: +25% XP on that project's next task. |
| A task finishes (15% of the time) | A wild Pokemon fit for your level joins the tall grass. Three free Poke Balls, and it waits a day. |
| You pass a quest tier | **Bronze, Silver or Gold**, each sized to your own pace. Every tier pays. |
| You keep a streak going | Shinies start showing up at 7 days, more at 30. Two days off a week never break it. |
| You come back from a few days off | **Rested XP**: your next XP counts double until the bank runs out. |

Agents are found by [OSC 7501](https://www.superlogical.com/rex/docs/build/program-status), the status protocol Claude Code, Codex and others already speak. Nothing is guessed from screen text.

---

## The game

### Your party and XP

You start by choosing **Bulbasaur, Charmander or Squirtle** on the trainer card (the sidebar says `Choose your starter`). XP earned before that waits for it.

While your Pokedex holds fewer Pokemon than you have projects, an agent starting in a new project brings a **helper**: a base form met at Lv1-3 in Pokemon Red/Blue (Caterpie, Weedle, Pidgey, Rattata, Spearow, Pikachu, a Nidoran, Jigglypuff or Farfetch'd), caught on the spot and made that project's mascot. Up to **5** helpers per save, so a new trainer quickly has a team.

Your **party** holds up to 6 Pokemon from your Pokedex. The first one **leads**: every XP award goes to it, whatever project the agent worked in. The others train at the **Day Care** and get 25% of it. Change the lead and the party on the trainer card (`p`).

- **10 XP** per finished task, **+5 per full minute** it ran, up to **50**
- **10 XP** for each finished sub-agent
- **Results** pay the rest: **+20** when the turn made a commit. The server also pays +30 for green tests and +50 plus an Ultra Ball for a merge, but Rex doesn't report those yet. Each pays once per turn.
- **Daily diminishing returns**, the same in 1 repo or 10: the day's turns 1-5 pay in full, 6-20 pay 40%, 21-50 pay 10%, then 3%.
- **Rested XP** for time away: each day off beyond the two a week a streak allows banks one day of your own average XP, up to three days of it, and XP counts double until the bank is spent. A normal weekend banks nothing, so taking the weekend off costs you nothing and a holiday gives you a running start.
- Level *n* costs `4 × n²` XP: Lv 16 is 1,024 XP, Lv 100 is 40,000

Every project (a git repo, else a folder) has a **mascot**, drawn on its agents' cards and tabs. It's always one of your catches: a new project gets a helper (see above) or one of the Pokemon you've caught, and a mascot you no longer have is swapped for one you do. It's cosmetic: pick another of your catches with `p` in the sidebar.

Pokemon **evolve at their real Gen 1 levels**. Charmander becomes Charmeleon at 16. Dratini makes you wait until 30, then 55. Magikarp is still Magikarp until 20.

Stone and trade evolutions need the item: Fire, Water, Thunder, Leaf and Moon Stones, and a **Link Cable** for the four that used to need a friend. Long tasks and quests drop them, and you choose when to use one on a party member (trainer card, `p`, then `1`-`3`).

### Wild encounters

![The battle stage: a wild Eevee on a painted Gen 1 field, its catch odds, your lead Charmander and the ball menu](docs/wild-encounter.png)

- **3 free Poke Balls** per encounter, then any Poke Balls in your bag. Great Balls (×1.5) and Ultra Balls (×2) come from the bag too.
- **What you meet grows with you.** The level that counts is your party's highest or your trainer level, whichever is higher, and never under **5** (the games' starter level). Base forms turn up from the lowest level they're met at in Pokemon Red/Blue (Pidgey, Rattata, Caterpie, Weedle and Pikachu from the start, Growlithe and Dratini at 15, Snorlax at 30); evolved forms from the level they evolve at (Charmeleon at 16, Charizard at 36), stone and trade evolutions with their earlier form (Raichu with Pikachu). An evolved Pokemon is **caught at that level**, not at Lv1.
- Base odds: **60%** for most, **35%** for final evolutions and for legendaries, which come from milestones (a bird for three weekly quests in a row, Mewtwo for the Champion, Mew after the other 150) and wait until caught. 40% of wild Pokemon are species you don't have yet, among those your level has reached.
- **Keep working and it weakens.** Each task finished while it waits adds 25% to your odds, up to three times.
- **The tall grass** holds up to 5 wild Pokemon. Each waits 24 hours, then leaves. Nothing opens on its own: the sidebar shows `Tall grass 2/5`; open it with `e`, a click or `ctrl+a e` and pick which one to throw at.
- **The battle** is a painted Gen 1 stage: a backdrop, turf pads and name boxes as PNG art, with the CATCH odds and your lead's XP drawn live on top. A throw plays out before the result: the ball arcs over, the Pokemon goes inside, the ball wobbles 1 to 3 times, then Gotcha! with stars, a breakout, or the Pokemon runs off.

  [![Three fights: Pikachu breaks free, the second ball catches it, then Snorlax runs off](docs/fights.gif)](docs/fights.mp4)

  Three fights in 20 seconds: a breakout, a catch and a flee. Click for the full-size video (`docs/fights.mp4`).
- A toast for a new one depends on `pokedex set alert`: `smart` (the default) only while no agent is working, `on` always, `off` never.

### Hard mode

Off by default. With `pokedex set hard-mode on`, an agent left waiting on you for 10 minutes makes its project's mascot faint, and that project's next task earns no XP.

### Kanto Dex

![The Kanto Dex: a grid of caught Pokemon with their sprites](docs/kanto-dex.png)

All 151, searchable by name or number. Your catches are lit; the ones you're missing stay as dim sprites, still searchable. Every catch remembers how you got it (your starter, a gift, caught wild, evolved, a former project partner), where and when. Shinies get a gold mark.

### Trainer card

![The trainer card: stats, recent catches, badges, quests, bag and partners](docs/trainer-card.png)

- **Your trainer level** comes from all the XP you ever earned: level *n* starts at `40 × n²`. **Gifts** arrive at trainer levels 5 (Eevee), 10 (Lapras), 15 (Omanyte or Kabuto), 20 (Hitmonlee or Hitmonchan) and 30 (Porygon); when there's a choice, the card asks (`g`).
- **Your party**, the lead first. `p` opens the party editor: `enter` makes a Pokemon the lead, `space` adds or removes it, `1`-`3` use a stone or the Link Cable.
- **Eight gyms**, one open at a time, shown on the card with every way to win it: Brock (5 active days), Misty (blocked agents answered), Lt. Surge (commits), Erika (variety), Koga (Silver quests), Sabrina (long tasks), Blaine (an 8-week streak or 30 active days), Giovanni (Lv 50 and 100 caught, or 30 caught while his gym is open, plus work merged on 40 different days or 90 active days in all). Counts are sized to your own median. Then the **Elite Four**, one member a week, and **Champion**: your team goes into the Hall of Fame. Task counts earn side medals (Rookie, Veteran, Marathon); badges from before the gyms stay as Classic medals and give their gym a head start.
- **Three daily quests and one weekly, sized to you.** Each has **Bronze, Silver and Gold** at 50%, 100% and 150% of your own median over the past two weeks, never below a floor, so a quiet week asks less of you and a heavy one asks more. Every tier pays: a daily quest gives a Great Ball, then two, then an Ultra Ball and 50 PokéDollars. A quest is only offered when your last 30 days show you can do it, and `1`-`3` (or a click) **rerolls** one that hasn't paid yet, once a day.
- **Your streak**, which counts days rather than amount: a day keeps it when 5 of the 7 days ending with it were active, so any two days off a week are fine. A **Streak Freeze** arrives every 7 active days (2 at most) and spends itself on a missing day that would otherwise break it. The card shows how many you hold.
- **Your bag**, your PokéDollars, any Rested XP waiting, and your recent catches.

A new save opens on **Professor Oak's** five first steps (open an agent, finish a task, catch a wild Pokemon, change your lead, open this card); finishing them pays 5 Poke Balls. A save from before the party opens the card on a short **New Pokedex** tour, once.

---

## Install

You need [Bun](https://bun.sh), Rex and the [Pokedex agents server](https://github.com/anthonymq/pokedex-agents-server), which holds the game and your progress. Clone both:

```sh
git clone https://github.com/anthonymq/pokedex-agents-server.git ~/.local/share/pokedex-agents-server
git clone https://github.com/anthonymq/pokemon-rex.git ~/.config/rex/pokedex
```

The Pokedex starts the server when it isn't running. Put the server somewhere else with `$POKEDEX_SERVER_DIR` or `server.dir` in the config.

Add one line to `~/.config/rex/init.lua`:

```lua
require("pokedex")
```

Then `rex config reload`, and press `ctrl+a o`.

Like it? A star on [anthonymq/pokemon-rex](https://github.com/anthonymq/pokemon-rex) helps the project (`gh api -X PUT /user/starred/anthonymq/pokemon-rex` stars it from the terminal).

Also playing in [pokemon-herdr](https://github.com/anthonymq/pokemon-herdr)? It uses the same server, so both apps share one save, and a project whose repo path is the same in both keeps its mascot. To replace your progress with a copy of an old Herdr `shared.json` instead, run `bun ~/.config/rex/pokedex/bin/pokedex.js import-herdr [file] --force`. The server keeps a backup.

---

## Keys

| Key | Action | What it opens |
| --- | --- | --- |
| `ctrl+a o` | `pokedex_toggle` | The sidebar, a full-height pane at the edge of the current tab. Again to close. |
| `ctrl+a g` | `pokedex_jump` | Teleport to the agent you picked in the sidebar, else the one that most needs you (blocked, then done, then working). |
| `ctrl+a d` | `pokedex_collection` | The Kanto Dex. |
| `ctrl+a t` | `pokedex_trainer` | The trainer card. |
| `ctrl+a e` | `pokedex_encounter` | The tall grass: the waiting wild Pokemon, focused so you can throw. |
| `ctrl+a l` | `pokedex_recap` | The trainer's log: your last work day. |
| `ctrl+a a` | `pokedex_go_to_agent` | Rex's own command palette lists your agents (mascot, project, task, status), most urgent first; pick one to go to it. |
| `ctrl+a w` | `pokedex_tall_grass` | The command palette lists the wild Pokemon waiting; pick one and the battle opens on it. |

Dialogs slide in (the battle drops from the top, the others grow from the center). `q` or `Escape` hides a dialog instead of closing it, so opening it again brings the same pane back at once.

All eight are in the command palette under "Pokedex". Change the keys in `pokedex/init.lua` if they clash with yours.

In the sidebar:

| Key | |
| --- | --- |
| `h` `j` `k` `l` or arrows | select an agent |
| `enter` or click | go to that agent's tab and focus its pane |
| `p` or right-click | choose the project's mascot from your catches |
| `a` or the `+n` chip | the agent's party: its sub-agents, each with its Pokemon, status and latest message |
| `f` | pin the agent to the top, under PINNED (again to unpin) |
| `L` | the trainer's log |
| `s` | group agents by priority or by session |
| `d` `t` `e` | Kanto Dex, trainer card (party, starter, gifts), tall grass |
| `?` `q` | help, close |

On the battle stage: `←` `→` choose a Pokemon, `1` Poke Ball, `2` Great Ball, `3` Ultra Ball, `r` run, `q` close (they keep waiting). Or click.

On the trainer card: `p` party, `c` starter, `g` a waiting gift, `1`-`3` reroll one of today's quests, `s` share on X, `q` close. Or click.

---

## The sidebar, top to bottom

![The painted Pokedex sidebar: four projects with their partner Pokemon, agents grouped by status, and the selected agent waiting on you](docs/sidebar.png)

- **The brand plate**: the lens and three status lights (yellow when an agent needs you, cyan when one is working).
- **PROJECTS / SESSIONS**: each session is a heading band, its tabs are rows under it with the mascot of the agent in that tab and a mark (`!` needs you, `*` done, a spinner while working). Click a row to go to that tab.
- **POKEMON / AGENTS**: the Kanto Dex button, then one tile per agent under PINNED, NEEDS YOU, DONE, WORKING and IDLE. A tile is the mascot over a nameplate with the project's name, as in pokemon-herdr; a working mascot plays its animation (shiny ones bob, having no frames), a blocked tile glows amber, and a `+n` chip with small portraits shows its sub-agents. Owned shinies use their shiny art everywhere.
- **The agent card**: project, status, mascot, program, its task, and your lead's level and XP strip.
- **The news row**: the latest news, else what waits on the trainer card (`Choose your starter`, a gift), else the tall grass.
- **The trainer strip**: trainer level, streak, badges. Click it for the trainer card.

**News** (evolutions, badges, a "Welcome back!" summary) shows as a small floating pane at the top right of the session it happened in, for 7 seconds, without taking focus. Small news (level-ups, found items, quests) only shows in the sidebar's news row; the server sums it up in the "Welcome back!" note after 2 hours away.

**Tab names.** Rex's own sidebar can't hold custom content, but it shows tab names. With `labels.enabled`, a tab holding an agent is named after its mascot, such as `Meowth · rex`. Only tabs still carrying Rex's default name are renamed; a tab you named yourself is left alone. Agent panes get the same treatment with the mascot's level, such as `Pikachu Lv12 · kanto-web`.

**Rex-native alerts.** The sidebar reports its news to Rex with the program status protocol (OSC 7501, `app=pokedex`): a waiting wild Pokemon shows as blocked, an evolution or a badge as done, then it goes back to idle. Rex shows it as the tab's indicator, the Dock badge, a system notification and its sound. The daemon never counts Pokedex panes as agents. `toasts.enabled` turns these off too.

**The housing** behind the sidebar is painted: the red Kanto MK-I shell and its screen bezels are PNG slices drawn under the text.

---

## Settings

Optional, in `~/.local/state/rex-pokedex/config.json`:

```json
{
  "sidebar": { "auto": true, "side": "left", "columns": 30 },
  "labels": { "enabled": true },
  "toasts": { "enabled": false }
}
```

| Setting | |
| --- | --- |
| `sidebar.side` | `right` (default) or `left`. |
| `sidebar.columns` | Width in terminal cells, the same in every tab. 30 is slim and still fits everything. |
| `sidebar.width` | Width as a share of the tab (default 0.25), used when `columns` is absent. |
| `sidebar.auto` | Keep the sidebar open in every session's current tab, so it is there wherever you switch. |
| `labels.enabled` | Name agent tabs after their mascot. |
| `toasts.enabled` | The floating news pane (on by default). |
| `ui` | `"terminal"` keeps the painted terminal panes on a Rex that has native blocks (see below). |

Game options are the server's, shared with pokemon-herdr, and shown by `pokedex status` and on the trainer card: `pokedex set alert off|on|smart` and `pokedex set hard-mode on|off`.

The evolution and badge jingles are the server's: turn them off with `"sounds": { "enabled": false }` in `~/.local/state/pokedex-agents-server/config.json`. Off macOS the server hands them to Rex, which plays them with the first of `mpv`, `ffplay`, `mpg123` or `play` (sox) it finds.

Rex only knows a pane's real size while it is on screen, so with `columns` the sidebar measures itself when shown and moves its own border; a sidebar opened in a background tab settles to the exact width when you first look at it.

---

## Commands

```sh
pokedex toggle                 # sidebar in this window
pokedex open collection        # add --pick <project> for the mascot picker
pokedex open trainer           # also the party, the starter choice and gifts
pokedex open encounter
pokedex open recap             # the trainer's log; add a day (YYYY-MM-DD) for another one
pokedex open party <block>     # an agent's sub-agents
pokedex status                 # daemon, trainer, options and agents as text
                               # also any reports queued for the server, and a rules mismatch
pokedex set alert smart        # off | on | smart: toasts for new wild Pokemon
pokedex set hard-mode off      # on: mascots can faint
pokedex catch 25               # debug only (server started with POKEDEX_DEBUG=1)
pokedex release 25             # let a species go: it leaves the Pokedex, the party and its projects
pokedex spawn 143              # debug only: a wild Snorlax (no number: any) in the tall grass, then the battle
pokedex stop | log             # the daemon
```

(`pokedex` here is `bun ~/.config/rex/pokedex/bin/pokedex.js`.)

---

## Native blocks

On Rex Server 1.1 (a preview for now), the sidebar and every dialog are native Rex blocks instead of programs in a terminal: seven block types, `com.anthonymq.pokedex.sidebar`, `.collection`, `.trainer`, `.encounter`, `.recap`, `.party` and `.toast`. `init.lua` declares them, so there is nothing to turn on.

![The sidebar and the battle as native blocks](docs/blocks.png)

- **They come back.** After `rex config reload` or a Rex restart every block is where it was, a hidden battle included. A terminal pane comes back as a shell.
- **They open like any block**: `rex block new com.anthonymq.pokedex.collection`. `pokedex open` and the keys open them too, as before.
- **The art is coarser.** Rex's Lua blocks can't show pictures yet, so sprites are drawn with block characters, 2 x 3 dots a cell, and the pixel font is ordinary text.
- **No native alerts.** Only a terminal can report a program status, so news shows in the sidebar's news row and the toast.

Prefer the painted panes? Set `"ui": "terminal"` in the settings. An older Rex always gets them. Rex's block API is experimental and undocumented (this was built against 1.1.0-preview.3), so an update may break the blocks; that setting is the way back.

---

## How it works

Every view draws a grid of cells and pictures. In a terminal pane it is an ordinary terminal app, in true color, with the real sprites and the pixel-font headings through kitty graphics, which Rex's terminal supports.

- **In a native block** the same view runs without a terminal. A block (`blocks/init.lua`) only paints rows and reports its size, keys and clicks as Rex events. The daemon hears them, runs the view and sends back the rows that changed, over one connection (`blocks/pump.lua`). Rex stops any program a block starts itself after 30 seconds, which is why the daemon does it.

- **The game** is the [Pokedex agents server](https://github.com/anthonymq/pokedex-agents-server)'s. It plays the rules and keeps your progress. Every pokedex process follows it live and sends it what happens, so Rex and Herdr play one save.
- **A daemon** (`pokedex daemon`) follows `rex events --all` for every session. When an agent goes from working to idle or done, it reports the finished task to the server (and a commit, when the repo's HEAD moved to a new one during the turn, and the branch it ran on), and it shows the news Rex caused as toasts. A finished agent stays DONE until its pane gets focus, even if the agent reports idle first (a finish watched in its own pane stays DONE until you leave and come back); after that, a done the agent leaves behind shows as idle. Rex doesn't say which session the app shows, so focus means the focused pane of a session's active tab. It starts with the Rex server, and any pokedex command restarts it if it is gone. XP only counts while it runs.
- **Nothing is lost while the server is down.** Each report carries the moment it happened. One the server can't take waits in `outbox.json` and goes out, oldest first, once it answers again; the server counts it on its own day. `pokedex status` says how many are waiting. A report more than 3 days late is dropped.
- **The clock belongs to the server.** It sends today's quests and your live streak with the state, and the views draw them as sent, so this copy of the rules can never show different ones. It also sends its rules version: when it differs from this copy's, the sidebar and `pokedex status` say to run `scripts/sync-game.sh`.
- **Your project names stay on your machine.** The server keys projects in the save by a hash, and keeps the readable paths beside it in `local.json`. Rex is sent those names, so cards and the Dex still read `pokedex-agents-server`, while the save itself holds no path.
- **Rex's own state** lives in `~/.local/state/rex-pokedex/` (`$XDG_STATE_HOME`, or `$POKEDEX_STATE`): the settings, the daemon's pid and log, and `agents.json`, the daemon's live list of agents.

### Differences from pokemon-herdr

- No window chrome: Rex's own tabs, pane frames and status stay as they are.
- `enter` in the sidebar shows the agent's tab only when Remote Control is on in Rex's settings. With it off, the sidebar remembers the pick and `ctrl+a g` takes you there.
- Drag reordering and the alerts drawer are not ported: Rex's tabs are its own, and `ctrl+a g` jumps to the agent that needs you.
- Rex's sub-agents are records an agent reports beside its own, not terminals, so their party lists what the agent said about them; there is no field log, SAY or STOP for them.
- A preview frame (`POKEDEX_DUMP`) never starts the daemon.
- The blocked pulse is a blinking `!` (terminal pictures can't fade).

---

## Develop

The rules and their tests live in pokedex-agents-server. `src/game.js` and `src/pokemon.js` are copies of its files, kept for read-only helpers (levels, names, odds). `scripts/sync-game.sh` refreshes them, and `--check` reports a copy that differs. `src/herdr.js` stands in for Herdr's `herdr` module (`tsconfig.json` maps the import), and it refuses any change to the game: changes go through `src/client.js`.

To look at a view without a terminal, dump one frame and turn it into a PNG (needs Pillow):

```sh
POKEDEX_DUMP=/tmp/frame.json POKEDEX_SIZE=100x34 bun bin/pokedex.js collection
python3 tools/preview.py /tmp/frame.json /tmp/frame.png
```

Add `POKEDEX_UI=block` to the first for the frame a native block shows.

`python3 tools/make_art.py` redraws `assets/ui/`: the lens, the lights and the pixel-font glyph strips. `python3 tools/make_housing.py` redraws the sidebar housing slices (`assets/ui/housing-*.png`) and `python3 tools/make_battle.py` the battle backdrop, boxes and Poke Balls (`battle-*.png`, `ball-*.png`).

| File | |
| --- | --- |
| `src/game.js`, `src/pokemon.js` | the rules and names, from pokemon-herdr |
| `src/herdr.js` | shared state file, lock, settings, notify and sound hooks |
| `src/daemon.js` | follows Rex events, tracks agents, awards XP |
| `src/core.js` | mascots, news, toasts, opening dialogs |
| `src/rex.js` | `rex` CLI wrappers: views, splits, floating panes |
| `src/term.js`, `src/png.js` | the TUI kit: cells, kitty pictures, input; PNG reading, sprite cropping |
| `blocks/init.lua`, `blocks/pump.lua` | the native block types, and the connection their frames go through |
| `src/blocks.js`, `src/cells.js` | runs a view behind each block (in the daemon); pictures as text cells |
| `src/views/` | sidebar, collection, trainer (with `party.js`: party, starter, gifts, the New Pokedex tour), encounter (the battle stage), recap (the trainer's log), subparty (an agent's sub-agents), toast; `chrome.js` is their shared header |
| `src/anim.js`, `assets/pokemon/anim/` | the working animations: PNG frames cut from PokeAPI's Black/White sprites, copied from pokemon-herdr |
| `tools/` | `make_art.py` draws the UI art, `preview.py` renders a dumped frame |
| `init.lua` | Rex actions and keys |

---

Sprites and Pokemon names are third-party artwork; see [NOTICE.md](NOTICE.md). The screenshots show a staged session with scripted agents.
