-- Lazy.nvim runs this file when the spec has no `build` field. A string build
-- goes through `vim.env.SHELL or &shell`, which is cmd.exe in a Windows GUI;
-- this loads the module and finds a POSIX shell instead. vim-plug and packer
-- keep using `do` / `run` with ./install.sh.
local source = debug.getinfo(1, "S").source:sub(2)
local root = vim.fn.fnamemodify(source, ":p:h")

package.path = root .. "/lua/?.lua;" .. root .. "/lua/?/init.lua;" .. package.path
local install = require("markdown_viewer.install")

if type(coroutine.isyieldable) == "function" and coroutine.isyieldable() then
  coroutine.yield("mdv: installing the preview server")
end

local ok, err = install.run()
if not ok then
  error("mdv: " .. err)
end
