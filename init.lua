-- Pokedex for Rex: actions and keys. Loaded from ~/.config/rex/init.lua with
--   require("pokedex")
-- The actions only start `bin/pokedex.js`; everything else lives there.

local home = os.getenv("HOME") or ""
local dir = (os.getenv("XDG_CONFIG_HOME") or (home .. "/.config")) .. "/rex/pokedex"
local cli = dir .. "/bin/pokedex.js"

local function exists(path)
  local f = io.open(path, "r")
  if f then f:close() return true end
  return false
end

-- The Rex server doesn't always have your shell's PATH, so look for bun in the usual places.
local bun = os.getenv("POKEDEX_BUN")
if not bun then
  for _, path in ipairs({ "/opt/homebrew/bin/bun", home .. "/.bun/bin/bun", "/usr/local/bin/bun", "/usr/bin/bun" }) do
    if exists(path) then bun = path break end
  end
end
bun = bun or "bun"

local function pokedex(ctx, ...)
  local argv = { bun, cli, ... }
  if ctx and ctx.session_id then
    argv[#argv + 1] = "--session"
    argv[#argv + 1] = ctx.session_id
  end
  if ctx and ctx.block_id then
    argv[#argv + 1] = "--block"
    argv[#argv + 1] = ctx.block_id
  end
  local h, err = rex.exec.start(argv, { detach = true, stdout = false, stderr = false })
  if not h then rex.log("warn", "pokedex: " .. tostring(err)) end
end

rex.action{
  name = "pokedex_toggle", title = "Pokedex: Toggle Sidebar", category = "Pokedex",
  keywords = "pokemon agents sidebar",
  run = function(ctx) pokedex(ctx, "toggle") end,
}
rex.action{
  name = "pokedex_collection", title = "Pokedex: Kanto Dex", category = "Pokedex",
  keywords = "pokemon collection caught",
  run = function(ctx) pokedex(ctx, "open", "collection") end,
}
rex.action{
  name = "pokedex_trainer", title = "Pokedex: Trainer Card", category = "Pokedex",
  keywords = "pokemon badges streak quests",
  run = function(ctx) pokedex(ctx, "open", "trainer") end,
}
rex.action{
  name = "pokedex_recap", title = "Pokedex: Trainer's Log", category = "Pokedex",
  keywords = "pokemon recap yesterday summary daily log",
  run = function(ctx) pokedex(ctx, "open", "recap") end,
}
rex.action{
  name = "pokedex_encounter", title = "Pokedex: Wild Encounter", category = "Pokedex",
  keywords = "pokemon wild catch ball",
  run = function(ctx) pokedex(ctx, "open", "encounter") end,
}

-- Teleport: show the agent picked in the sidebar a moment ago, else the one that most needs
-- you (blocked first, then done, then working). It runs inside the app, so it works with
-- Remote Control off, from any pane.
local state = (os.getenv("POKEDEX_STATE") or ((os.getenv("XDG_STATE_HOME") or (home .. "/.local/state")) .. "/rex-pokedex"))
local function read_json(path)
  local f = io.open(path, "r")
  if not f then return nil end
  local text = f:read("*a")
  f:close()
  return (rex.json.decode(text))
end
local urgency = { blocked = 0, done = 1, working = 2, idle = 3 }
local function focus_agent(target)
  if target.block then rex.session.focus_block{ session_id = target.session, block_id = target.block } end
  rex.client.queue("session.select", { session_id = target.session, window_id = target.window })
end
local function elapsed(ms)
  local minutes = math.floor(math.max(0, ms) / 60000)
  if minutes < 1 then return "<1m" end
  if minutes < 60 then return minutes .. "m" end
  if minutes < 1440 then return math.floor(minutes / 60) .. "h" end
  return math.floor(minutes / 1440) .. "d"
end
local function cli_json(command)
  local r, err = rex.exec({ bun, cli, command, "--json" }, { timeout = 8 })
  if not r or not r.ok then
    rex.log("warn", "pokedex: " .. tostring(err or (r and r.stderr)))
    return nil
  end
  return rex.json.decode(r.stdout)
end
rex.action{
  name = "pokedex_go_to_agent", title = "Pokedex: Go to Agent", category = "Pokedex",
  keywords = "pokemon mascot project task agent picker",
  run = function(ctx)
    -- This command enriches agents.json with the same names as the sidebar.
    local agents = cli_json("agents")
    if not agents then return end
    table.sort(agents, function(a, b)
      local ap, bp = urgency[a.state] or 4, urgency[b.state] or 4
      if ap ~= bp then return ap < bp end
      if a.since ~= b.since then return (a.since or 0) > (b.since or 0) end
      return a.block < b.block
    end)
    local items, targets = {}, {}
    for _, a in ipairs(agents) do
      items[#items + 1] = {
        id = a.block, title = a.mascot .. " - " .. a.projectLabel,
        subtitle = a.msg ~= "" and a.msg or a.title or "", icon = "terminal",
        detail = a.state .. " " .. elapsed(os.time() * 1000 - (a.since or os.time() * 1000)),
      }
      targets[a.block] = a
    end
    local id = rex.ui.pick{ title = "Pokedex: Go to Agent", placeholder = "Filter agents", items = items }
    if id then focus_agent(targets[id]) end
  end,
}
rex.action{
  name = "pokedex_tall_grass", title = "Pokedex: Tall Grass", category = "Pokedex",
  keywords = "pokemon wild encounter catch picker",
  run = function(ctx)
    local wild = cli_json("wild")
    if not wild then return end
    local items, targets = {}, {}
    for _, e in ipairs(wild) do
      items[#items + 1] = {
        id = tostring(e.index), title = e.name, icon = "star",
        subtitle = tostring(e.balls) .. " free Poke Balls",
        detail = e.staying and "stays until caught" or "leaves in " .. elapsed(e.expiresIn),
      }
      targets[tostring(e.index)] = tostring(e.id) .. ":" .. tostring(e.at)
    end
    local index = rex.ui.pick{ title = "Pokedex: Tall Grass", placeholder = "Filter wild Pokemon", items = items }
    if index then pokedex(ctx, "open", "encounter", "--index", index, "--wild", targets[index]) end
  end,
}
rex.action{
  name = "pokedex_jump", title = "Pokedex: Jump to Agent", category = "Pokedex",
  keywords = "pokemon teleport goto agent needs you blocked next",
  run = function(ctx)
    local target
    local picked = read_json(state .. "/goto.json")
    if picked and picked.session and picked.at and os.time() * 1000 - picked.at < 60000 then
      target = { session = picked.session, window = picked.window, block = picked.block }
      os.remove(state .. "/goto.json")
    else
      local snap = read_json(state .. "/agents.json")
      for _, a in ipairs(snap and snap.agents or {}) do
        if a.block ~= ctx.block_id and (not target
            or urgency[a.state] < urgency[target.state]
            or (urgency[a.state] == urgency[target.state] and a.since > target.since)) then
          target = a
        end
      end
    end
    if not target then return "no agent to jump to" end
    focus_agent(target)
  end,
}

rex.bind("ctrl+a>o", "pokedex_toggle")
rex.bind("ctrl+a>g", "pokedex_jump")
rex.bind("ctrl+a>d", "pokedex_collection")
rex.bind("ctrl+a>t", "pokedex_trainer")
rex.bind("ctrl+a>e", "pokedex_encounter")
rex.bind("ctrl+a>l", "pokedex_recap")
rex.bind("ctrl+a>a", "pokedex_go_to_agent")
rex.bind("ctrl+a>w", "pokedex_tall_grass")

-- XP counts while the daemon runs, so start it with the server. A second copy exits at once.
-- Rex hands what it starts its own open files, its start lock among them. The daemon outlives Rex, and
-- while it holds that lock Rex can't start again, so the shell closes them first.
local start = 'exec 3>&- 4>&- 5>&- 6>&- 7>&- 8>&- 9>&-; exec "$@"'
rex.exec.start({ "/bin/sh", "-c", start, "sh", bun, cli, "daemon" }, { detach = true, stdout = false, stderr = false })

-- The dialogs as native Rex blocks, on a Rex that has them (1.1): the daemon draws them (blocks/init.lua,
-- src/blocks.js). Without them, or with { "ui": "terminal" } in config.json, they run in terminal panes.
-- The sidebar always does: a block can't show its pictures or raise its alerts.
if rex.plugin then
  rex.plugin{ name = "pokedex", module = "pokedex.blocks", settings = { bun = bun, cli = cli } }
end
