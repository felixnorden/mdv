" Commands and maps come from the configuration: buffer-local in a configured
" filetype, or global when `preview.command_for_global` is on. The baseline
" plugin in the same runtime path is a conflict, reported before any command
" exists. A plugin that loads after a buffer's FileType event sweeps the
" already-loaded buffers, so a lazy-loaded plugin still has its commands (G-50).

if exists('g:loaded_markdown_viewer')
  finish
endif
let g:loaded_markdown_viewer = 1

let s:plugin_dir = fnamemodify(expand('<sfile>:p'), ':h:h')

function! s:BaselineDir() abort
  for l:dir in split(&runtimepath, ',')
    if filereadable(l:dir . '/plugin/mkdp.vim')
      return l:dir
    endif
  endfor
  return v:null
endfunction

let s:baseline = s:BaselineDir()
if s:baseline isnot v:null
  echohl ErrorMsg
  echomsg printf(
        \ 'Markdown Viewer: both plugins are on the runtime path: the baseline plugin at %s and this plugin at %s. Remove the baseline plugin.',
        \ s:baseline,
        \ s:plugin_dir)
  echohl None
  finish
endif

command! MarkdownViewerHealth call markdown_viewer#health#print()
command! MarkdownViewerInstall call markdown_viewer#install#run()

function! s:Configured(filetype) abort
  let l:filetypes = get(markdown_viewer#init#get().values, 'preview.filetypes', ['markdown'])
  return index(l:filetypes, a:filetype) >= 0
endfunction

function! s:BufferCommands() abort
  command! -buffer MarkdownPreview call markdown_viewer#session#preview()
  command! -buffer MarkdownPreviewStop call markdown_viewer#session#stop()
  command! -buffer MarkdownPreviewToggle call markdown_viewer#session#toggle()
  command! -buffer -nargs=* MarkdownExport call markdown_viewer#session#export(join([<f-args>], ' '))
  command! -buffer MarkdownExportStop call markdown_viewer#session#export_stop()

  nnoremap <buffer> <silent> <Plug>(MarkdownPreview) <Cmd>MarkdownPreview<CR>
  inoremap <buffer> <silent> <Plug>(MarkdownPreview) <Cmd>MarkdownPreview<CR>
  nnoremap <buffer> <silent> <Plug>(MarkdownPreviewStop) <Cmd>MarkdownPreviewStop<CR>
  inoremap <buffer> <silent> <Plug>(MarkdownPreviewStop) <Cmd>MarkdownPreviewStop<CR>
  nnoremap <buffer> <silent> <Plug>(MarkdownPreviewToggle) <Cmd>MarkdownPreviewToggle<CR>
  inoremap <buffer> <silent> <Plug>(MarkdownPreviewToggle) <Cmd>MarkdownPreviewToggle<CR>
  nnoremap <buffer> <silent> <Plug>(MarkdownExport) <Cmd>MarkdownExport<CR>
  inoremap <buffer> <silent> <Plug>(MarkdownExport) <Cmd>MarkdownExport<CR>
  nnoremap <buffer> <silent> <Plug>(MarkdownExportStop) <Cmd>MarkdownExportStop<CR>
  inoremap <buffer> <silent> <Plug>(MarkdownExportStop) <Cmd>MarkdownExportStop<CR>
endfunction

function! s:GlobalCommands() abort
  command! MarkdownPreview call markdown_viewer#session#preview()
  command! MarkdownPreviewStop call markdown_viewer#session#stop()
  command! MarkdownPreviewToggle call markdown_viewer#session#toggle()
  command! -nargs=* MarkdownExport call markdown_viewer#session#export(join([<f-args>], ' '))
  command! MarkdownExportStop call markdown_viewer#session#export_stop()

  nnoremap <silent> <Plug>(MarkdownPreview) <Cmd>MarkdownPreview<CR>
  inoremap <silent> <Plug>(MarkdownPreview) <Cmd>MarkdownPreview<CR>
  nnoremap <silent> <Plug>(MarkdownPreviewStop) <Cmd>MarkdownPreviewStop<CR>
  inoremap <silent> <Plug>(MarkdownPreviewStop) <Cmd>MarkdownPreviewStop<CR>
  nnoremap <silent> <Plug>(MarkdownPreviewToggle) <Cmd>MarkdownPreviewToggle<CR>
  inoremap <silent> <Plug>(MarkdownPreviewToggle) <Cmd>MarkdownPreviewToggle<CR>
  nnoremap <silent> <Plug>(MarkdownExport) <Cmd>MarkdownExport<CR>
  inoremap <silent> <Plug>(MarkdownExport) <Cmd>MarkdownExport<CR>
  nnoremap <silent> <Plug>(MarkdownExportStop) <Cmd>MarkdownExportStop<CR>
  inoremap <silent> <Plug>(MarkdownExportStop) <Cmd>MarkdownExportStop<CR>
endfunction

augroup markdown_viewer_filetype
  autocmd!
  autocmd FileType * if s:Configured(expand('<amatch>')) | call s:BufferCommands() | call markdown_viewer#session#auto_start(str2nr(expand('<abuf>'))) | endif
augroup END

let s:global_commands = get(markdown_viewer#init#get().values, 'preview.command_for_global', v:false) is v:true
if s:global_commands
  call s:GlobalCommands()
endif

" A lazily loaded plugin misses the FileType event of buffers that were already
" open, so nothing created their commands. Walk the loaded buffers and give each
" configured one the same treatment the FileType event would have (G-50). A
" buffer that refuses entry keeps no commands until its next FileType event.
for s:info in getbufinfo({'bufloaded': 1})
  if !s:Configured(getbufvar(s:info.bufnr, '&filetype'))
    continue
  endif
  if !s:global_commands
    let s:origin = bufnr('%')
    if s:info.bufnr != s:origin
      try
        noautocmd keepalt execute 'buffer ' . s:info.bufnr
      catch
        continue
      endtry
    endif
    call s:BufferCommands()
    if s:info.bufnr != s:origin
      noautocmd keepalt execute 'buffer ' . s:origin
    endif
  endif
  call markdown_viewer#session#auto_start(s:info.bufnr)
endfor
