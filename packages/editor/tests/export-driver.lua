-- One headless Neovim run of the shared export case table through the session's
-- pure target rule.
-- Run with: nvim --headless -u NONE -l packages/editor/tests/export-driver.lua
local source = debug.getinfo(1, "S").source:sub(2)
local root = vim.fn.fnamemodify(source, ":p:h:h:h:h")
local lua_dir = root .. "/packages/editor/nvim/lua"
package.path = lua_dir .. "/?.lua;" .. lua_dir .. "/?/init.lua;" .. package.path

local function out(line)
  io.stdout:write(line .. "\n")
  io.stdout:flush()
end

local function fail(message)
  out("FAIL editor:export: " .. message)
  os.exit(1)
end

local function denull(value)
  if value == vim.NIL then
    return nil
  end
  return value
end

local session = require("markdown_viewer.session")
local messages = require("markdown_viewer.messages")

local file = io.open(root .. "/packages/editor/tests/export-cases.json", "rb")
if file == nil then
  fail("no export-cases.json")
end
local suite = vim.json.decode(file:read("*a"))
file:close()

for _, case in ipairs(suite.cases) do
  local target = session.export_target(
    denull(case.argument),
    denull(case.source),
    denull(case.defaultFormat)
  )

  if case.expect.refusal ~= nil then
    if target.refusal ~= case.expect.refusal then
      fail(string.format("%s: refusal %s", case.name, tostring(target.refusal)))
    end
  else
    if target.destination ~= case.expect.destination then
      fail(string.format("%s: destination %s", case.name, tostring(target.destination)))
    end
    if target.format ~= case.expect.format then
      fail(string.format("%s: format %s", case.name, tostring(target.format)))
    end
  end

  out("OK export " .. case.name)
end

for _, case in ipairs(suite.progress or {}) do
  local line = messages.export_progress(case.stage, case.fraction)
  if line ~= case.expect then
    fail(string.format("progress %s: %s", case.stage, tostring(line)))
  end
  out("OK export progress " .. case.stage)
end

out("OK editor:export (nvim, " .. #suite.cases .. " cases)")
