-- Runs install.sh from the plugin root. Lazy.nvim runs a string build through
-- `vim.env.SHELL or &shell`, which is cmd.exe in a Windows GUI, so the build
-- file calls this module instead. `:MarkdownViewerInstall` is the manual path.
local M = {}

local function root()
  local source = debug.getinfo(1, "S").source:sub(2)
  return vim.fn.fnamemodify(source, ":p:h:h:h")
end

local function windows_shell()
  for _, base in ipairs({
    (vim.env.ProgramFiles or "") .. "\\Git",
    (vim.env.ProgramW6432 or "") .. "\\Git",
    (vim.env.LOCALAPPDATA or "") .. "\\Programs\\Git",
  }) do
    for _, tail in ipairs({ "\\bin\\sh.exe", "\\usr\\bin\\sh.exe" }) do
      local path = base .. tail
      if vim.fn.filereadable(path) == 1 then
        return path
      end
    end
  end
  return nil
end

--- The POSIX shell that runs install.sh, or nil when none is installed.
function M.shell()
  for _, name in ipairs({ "sh", "bash" }) do
    if vim.fn.executable(name) == 1 then
      local path = vim.fn.exepath(name)
      return path ~= "" and path or name
    end
  end
  if vim.fn.has("win32") == 1 then
    return windows_shell()
  end
  return nil
end

local function show(text)
  if text == nil then
    return
  end
  local trimmed = text:gsub("%s+$", "")
  if trimmed ~= "" then
    print(trimmed)
  end
end

--- Run the hook. Returns true on success, or false and a message.
function M.run()
  local shell = M.shell()
  if shell == nil then
    return false,
      "no POSIX shell found. Install Git for Windows, run install.sh from Git Bash once, or set g:markdown_viewer_server."
  end

  local dir = root()
  local result
  if type(vim.system) == "function" then
    local ok, completed = pcall(function()
      return vim.system({ shell, dir .. "/install.sh" }, { cwd = dir, text = true }):wait()
    end)
    if not ok then
      return false, tostring(completed)
    end
    result = completed
  else
    local output = vim.fn.system({ shell, dir .. "/install.sh" })
    result = { code = vim.v.shell_error, stdout = output, stderr = "" }
  end

  show(result.stdout)
  show(result.stderr)
  if result.code ~= 0 then
    return false, "install.sh exited " .. tostring(result.code)
  end
  return true
end

return M
