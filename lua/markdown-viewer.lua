-- The spec name may be dashed (`markdown-viewer`); the module is underscored.
-- Older lazy calls `require("markdown-viewer")` from `main or name`, so this
-- file keeps that name working. Current lazy finds `markdown_viewer` by its
-- normalized name. `main = "markdown_viewer"` stays the general answer for any
-- other spec name.
return require("markdown_viewer")
