" The install hook, reached from :MarkdownViewerInstall. system() uses &shell,
" which is cmd.exe in a Windows GUI, so the shell is named with a full path.
" Vim runs the adapter's install.sh, which delegates to the repository root.

let s:root = expand('<sfile>:p:h:h:h')

function! s:WindowsShell() abort
  let l:local = $LOCALAPPDATA ==# '' ? '' : $LOCALAPPDATA . '\Programs\Git'
  for l:base in [$ProgramFiles, $ProgramW6432, l:local]
    if l:base ==# ''
      continue
    endif
    for l:tail in ['\bin\sh.exe', '\usr\bin\sh.exe']
      let l:path = l:base . l:tail
      if filereadable(l:path)
        return l:path
      endif
    endfor
  endfor
  return ''
endfunction

function! s:Shell() abort
  for l:name in ['sh', 'bash']
    if executable(l:name)
      let l:path = exepath(l:name)
      return l:path ==# '' ? l:name : l:path
    endif
  endfor
  if has('win32')
    return s:WindowsShell()
  endif
  return ''
endfunction

function! markdown_viewer#install#run() abort
  let l:shell = s:Shell()
  if l:shell ==# ''
    echohl ErrorMsg
    echomsg 'Markdown Viewer: no POSIX shell found. Install Git for Windows, run install.sh from Git Bash once, or set g:markdown_viewer_server.'
    echohl None
    return 0
  endif

  let l:output = system(shellescape(l:shell) . ' ' . shellescape(s:root . '/install.sh'))
  let l:status = v:shell_error
  if l:output !=# ''
    echomsg substitute(l:output, '\n\+$', '', '')
  endif
  if l:status != 0
    echohl ErrorMsg
    echomsg 'Markdown Viewer: install.sh exited ' . l:status
    echohl None
    return 0
  endif
  return 1
endfunction
