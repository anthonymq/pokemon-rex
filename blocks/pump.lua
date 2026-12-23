-- Sends frames to the Pokedex blocks over one connection: `rex do blocks/pump.lua`, run by the daemon
-- (src/blocks.js). Each line of standard input is { session, block, rows, full? }; each answer is one
-- line, "ok" or the error, so the daemon sends a block its next frame only once this one arrived.
local attached = {}
local function attach(session)
  local _, err = rex.call("session.attach", { session_id = session })
  attached[session] = not err
end
local function send(m)
  return rex.block.call("com.anthonymq.pokedex", "frame", { session_id = m.session, block_id = m.block, rows = m.rows, full = m.full })
end
for line in io.lines() do
  local m = rex.json.decode(line)
  if not attached[m.session] then attach(m.session) end
  local _, err = send(m)
  if err and tostring(err):find("not attached", 1, true) then
    attach(m.session)
    _, err = send(m)
  end
  io.write((err and tostring(err):gsub("%s+", " ") or "ok"), "\n")
  io.stdout:flush()
end
