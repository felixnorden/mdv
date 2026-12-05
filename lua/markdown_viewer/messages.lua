local M = {}

M.unnamed = "Markdown Viewer: write the buffer to a file first, then run :MarkdownPreview."
M.not_running = "Markdown Viewer: no preview is running."

function M.oversize(bytes)
  return string.format(
    "Markdown Viewer: the buffer exceeds the %d-byte frame cap; split the file and retry.",
    bytes
  )
end

function M.start_failed(log)
  return string.format(
    "Markdown Viewer: the server did not start. Log: %s. Run :MarkdownPreview again.",
    log
  )
end

function M.timeout(ms, log)
  return string.format(
    "Markdown Viewer: the server did not answer within %d ms. Log: %s.",
    ms,
    log
  )
end

function M.dead_server(log, code)
  return string.format(
    "Markdown Viewer: the server exited (%s). Log: %s. Run :MarkdownPreview to start it again.",
    tostring(code),
    log
  )
end

--- One notification for one reason set; the lines are already ordered.
function M.diagnostics(lines)
  return table.concat(lines, "\n")
end

M.export_unnamed = "Markdown Viewer: this buffer has no name. Save it, then export."
M.export_running = "Markdown Viewer: an export is already running."

function M.export_running_at(destination, format)
  return string.format(
    "Markdown Viewer: an export to %s as %s is already running.",
    destination,
    format
  )
end
M.export_unreadable = "Markdown Viewer: the export server wrote an unreadable frame."
M.export_cancelled = "Markdown Viewer: export cancelled."

function M.export_unknown(argument)
  return string.format(
    "Markdown Viewer: %s is neither .pdf nor .html. Give a path ending in one of them.",
    argument
  )
end

function M.export_done(path)
  return string.format("Markdown Viewer: wrote %s.", path)
end

function M.export_started(destination)
  return string.format("Markdown Viewer: exporting to %s.", destination)
end

function M.export_not_running()
  return "Markdown Viewer: no export is running."
end

--- Five states in one line each: accepted, progress, done, failed, cancelled.
function M.export_progress(stage, fraction)
  if stage == "write" and fraction >= 1 then
    return "Markdown Viewer: export done"
  end
  return string.format(
    "Markdown Viewer: export %s %d%%",
    stage,
    math.floor(fraction * 100 + 0.5)
  )
end

function M.export_exited(code, log)
  return string.format(
    "Markdown Viewer: the export server exited (%s). Log: %s.",
    tostring(code),
    log
  )
end

return M
