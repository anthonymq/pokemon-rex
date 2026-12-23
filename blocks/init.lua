-- The Pokedex as Rex block types (Rex 1.1's experimental Lua blocks), declared by ../init.lua with
-- rex.plugin. A block here only paints and listens: the views stay in src/views, run by the daemon
-- (src/blocks.js). A block tells it what happens with events (`hello`, `input`), and the daemon answers
-- with the rows that changed, through the `frame` method. Rex ends any program a block starts after 30
-- seconds, so the views can't run from here.
local settings = rex.settings or {}
local CREATOR = "com.anthonymq.pokedex."
local TYPES = {
  { "sidebar", "Pokedex", "Your projects and coding agents, each with its Pokemon." },
  { "collection", "Kanto Dex", "The 151, caught or not. With args --pick <project>, chooses its mascot." },
  { "trainer", "Trainer Card", "Trainer level, quests, gyms, party, bag and badges." },
  { "encounter", "Wild Pokemon", "The tall grass: throw a ball at a waiting Pokemon, or run." },
  { "recap", "Trainer's Log", "The last work day, or args <YYYY-MM-DD>." },
  { "party", "Party", "An agent's sub-agents. args: the agent's block." },
  { "toast", "Pokedex News", "Evolutions, badges and catches, for a few seconds." },
}

-- One style per colour pair, shared by every block.
local styles = {}
local function style(fg, bg, bold)
  local key = fg .. bg .. (bold and "b" or "")
  local s = styles[key]
  if not s then
    s = rex.tui.style{ fg = fg, bg = bg, bold = bold }
    styles[key] = s
  end
  return s
end

local RUNS = 40 -- a print call takes this many runs at most
-- A row comes as { text, fg, bg, bold (0 or 1), text, ... }; kept as the arguments of its print calls.
local function prepare(row)
  local calls, call = {}, nil
  for i = 1, #row, 4 do
    if not call or #call >= RUNS * 2 then
      call = {}
      calls[#calls + 1] = call
    end
    call[#call + 1] = style(row[i + 1], row[i + 2], row[i + 3] == 1)
    call[#call + 1] = row[i]
  end
  return calls
end

local function hello(self)
  self:emit("hello", { view = self.cache.view, args = rex.json.array(self.options.args or {}) })
end

local function block_type(view, title, description)
  rex.block_type{
    name = CREATOR .. view, title = title, description = description,
    options = { args = "array?" },
    events = {
      hello = { view = "string", args = "array" },
      input = { ev = "object" },
    },
    create = function(self)
      self.cache.view = view
      hello(self)
      -- No daemon listening (it crashed, or was stopped): start it, and say hello again.
      local tries = 0
      self.cache.waiting = self:every(2, function()
        if self.cache.rows then return self.cache.waiting:stop() end
        tries = tries + 1
        if tries % 5 == 1 and settings.bun then rex.exec({ settings.bun, settings.cli, "ensure" }, { timeout = 10 }) end
        hello(self)
      end)
    end,
    draw = function(self, frame)
      local rows = self.cache.rows
      if not rows then
        frame:print(2, 1, rex.tui.style{ fg = "#819788" }, "Waiting for the Pokedex daemon...")
        return
      end
      for y = 1, frame.height do
        local x = 1
        for _, call in ipairs(rows[y] or {}) do x = frame:print(x, y, unpack(call)) end
      end
    end,
    key = function(self, ev) self:emit("input", { ev = { key = ev.key, text = ev.text } }) end,
    on = {
      mouse = function(self, ev)
        if ev.kind == "press" or ev.kind == "wheel" then
          self:emit("input", { ev = { mouse = ev.kind, button = ev.button, x = ev.x, y = ev.y, dy = ev.dy } })
        end
      end,
      paste = function(self, ev) self:emit("input", { ev = { paste = ev.text } }) end,
    },
    methods = {
      -- Rows that changed, by number ("1" is the top one); `full` replaces them all.
      frame = {
        args = { rows = "object", full = "boolean?" },
        run = function(self, args)
          if args.full or not self.cache.rows then self.cache.rows = {} end
          for y, row in pairs(args.rows) do self.cache.rows[tonumber(y)] = prepare(row) end
          self:redraw()
        end,
      },
      -- For a daemon that just started: the block introduces itself again.
      hello = function(self) hello(self) end,
    },
  }
end
for _, t in ipairs(TYPES) do block_type(unpack(t)) end
