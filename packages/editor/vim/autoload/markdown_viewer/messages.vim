" The same five messages as the Neovim module, in the second language.

function! markdown_viewer#messages#unnamed() abort
  return 'Markdown Viewer: write the buffer to a file first, then run :MarkdownPreview.'
endfunction

function! markdown_viewer#messages#oversize(bytes) abort
  return printf('Markdown Viewer: the buffer exceeds the %d-byte frame cap; split the file and retry.', a:bytes)
endfunction

function! markdown_viewer#messages#start_failed(log) abort
  return printf('Markdown Viewer: the server did not start. Log: %s. Run :MarkdownPreview again.', a:log)
endfunction

function! markdown_viewer#messages#timeout(ms, log) abort
  return printf('Markdown Viewer: the server did not answer within %d ms. Log: %s.', a:ms, a:log)
endfunction

function! markdown_viewer#messages#dead_server(log, code) abort
  return printf('Markdown Viewer: the server exited (%s). Log: %s. Run :MarkdownPreview to start it again.', a:code, a:log)
endfunction

function! markdown_viewer#messages#floor() abort
  return 'Markdown Viewer: Vim 8.2.1978 or newer is required for <Cmd>. Upgrade Vim, or use <C-o>:MarkdownPreview<CR> in insert mode.'
endfunction

" One notification for one reason set; the lines are already ordered.
function! markdown_viewer#messages#diagnostics(lines) abort
  return join(a:lines, "\n")
endfunction

function! markdown_viewer#messages#export_unnamed() abort
  return 'Markdown Viewer: this buffer has no name. Save it, then export.'
endfunction

function! markdown_viewer#messages#export_running() abort
  return 'Markdown Viewer: an export is already running.'
endfunction

function! markdown_viewer#messages#export_running_at(destination, format) abort
  return printf(
        \ 'Markdown Viewer: an export to %s as %s is already running.',
        \ a:destination,
        \ a:format)
endfunction

function! markdown_viewer#messages#export_unreadable() abort
  return 'Markdown Viewer: the export server wrote an unreadable frame.'
endfunction

function! markdown_viewer#messages#export_cancelled() abort
  return 'Markdown Viewer: export cancelled.'
endfunction

function! markdown_viewer#messages#export_unknown(argument) abort
  return printf(
        \ 'Markdown Viewer: %s is neither .pdf nor .html. Give a path ending in one of them.',
        \ a:argument)
endfunction

function! markdown_viewer#messages#export_done(path) abort
  return printf('Markdown Viewer: wrote %s.', a:path)
endfunction

function! markdown_viewer#messages#export_started(destination) abort
  return printf('Markdown Viewer: exporting to %s.', a:destination)
endfunction

function! markdown_viewer#messages#export_not_running() abort
  return 'Markdown Viewer: no export is running.'
endfunction

" Five states in one line each: accepted, progress, done, failed, cancelled.
function! markdown_viewer#messages#export_progress(stage, fraction) abort
  if a:stage ==# 'write' && a:fraction >= 1
    return 'Markdown Viewer: export done'
  endif
  return printf(
        \ 'Markdown Viewer: export %s %d%%',
        \ a:stage,
        \ float2nr(floor(a:fraction * 100 + 0.5)))
endfunction

function! markdown_viewer#messages#export_exited(code, log) abort
  return printf(
        \ 'Markdown Viewer: the export server exited (%s). Log: %s.',
        \ a:code,
        \ a:log)
endfunction
