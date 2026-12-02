-- Neovim resolves `:checkhealth <name>` to `lua/<name>/health.lua`, so a health
-- check named after the hyphenated plugin needs this shim. Both spellings,
-- `:checkhealth markdown-viewer` and `:checkhealth markdown_viewer`, print the
-- same report from `markdown_viewer.health`.
return require("markdown_viewer.health")
