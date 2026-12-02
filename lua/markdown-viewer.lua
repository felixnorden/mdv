-- The spec name is dashed, the module is not. lazy.nvim resolves its default
-- config target from `main or name`, so a spec that sets only
-- `name = "markdown-viewer"` calls `require("markdown-viewer")`. This file makes
-- that call reach the real module, so `opts` works without a `main` field.
-- `main = "markdown_viewer"` stays correct and remains the general answer for
-- any other spec name.
return require("markdown_viewer")
