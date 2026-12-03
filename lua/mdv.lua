-- The repository spec name is `mdv`, so lazy.nvim resolves `opts` to
-- `require("mdv")` when the spec sets no `name` or `main`. Return the real
-- module; `main = "markdown_viewer"` stays correct for any other spec name.
return require("markdown_viewer")
