" One Vim run of the shared export case table through the session's pure target
" rule.
" Run with: vim -u NONE -N -es -S packages/editor/tests/export-driver.vim
let s:root = expand('<sfile>:p:h:h:h:h')
let &runtimepath = s:root . '/packages/editor/vim,' . &runtimepath

function! s:Out(line) abort
  call writefile([a:line], '/dev/stdout', 'a')
endfunction

function! s:Fail(message) abort
  call s:Out('FAIL editor:export: ' . a:message)
  cquit
endfunction

let s:path = s:root . '/packages/editor/tests/export-cases.json'
if !filereadable(s:path)
  call s:Fail('no export-cases.json')
endif
let s:suite = json_decode(join(readfile(s:path), "\n"))

for s:case in s:suite.cases
  let s:target = markdown_viewer#session#export_target(
        \ s:case.argument,
        \ s:case.source,
        \ s:case.defaultFormat)

  if has_key(s:case.expect, 'refusal')
    if get(s:target, 'refusal', v:null) !=# s:case.expect.refusal
      call s:Fail(s:case.name . ': refusal ' . string(get(s:target, 'refusal', v:null)))
    endif
  else
    if get(s:target, 'destination', '') !=# s:case.expect.destination
      call s:Fail(s:case.name . ': destination ' . string(get(s:target, 'destination', v:null)))
    endif
    if get(s:target, 'format', '') !=# s:case.expect.format
      call s:Fail(s:case.name . ': format ' . string(get(s:target, 'format', v:null)))
    endif
  endif

  call s:Out('OK export ' . s:case.name)
endfor

for s:case in get(s:suite, 'progress', [])
  let s:line = markdown_viewer#messages#export_progress(s:case.stage, s:case.fraction)
  if s:line !=# s:case.expect
    call s:Fail('progress ' . s:case.stage . ': ' . s:line)
  endif
  call s:Out('OK export progress ' . s:case.stage)
endfor

call s:Out('OK editor:export (vim, ' . len(s:suite.cases) . ' cases)')
cquit 0
