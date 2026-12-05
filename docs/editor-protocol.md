# Editor protocol v1

The editor adapter and the server exchange JSON frames over the editor's
standard input and standard output. `EDITOR_PROTOCOL_VERSION` in
`packages/core/src/editor-protocol.ts` is `1`. One frame is one compact JSON
payload followed by one `0x0A` byte; compact JSON never contains a newline byte,
so one line is one frame by construction. A frame is capped at 67,108,864 bytes
before the buffer grows, and a frame above the cap ends the stream.

Logs go to a file named by `--log-file`, never to the frame stream.

## Start order

The server accepts the first two members in either order and remembers which
arrived first:

1. `configuration`, then `document`: the configuration is in effect before the
   first render.
2. `document`, then `configuration`: the document renders with defaults and the
   configuration applies to the next render.

After the first document the server binds the page, builds the client, renders,
and sends `ready`. A cursor sent before `ready` waits for the first document.

## Messages

| Direction     | `_tag`           | Fields                                                                                |
| ------------- | ---------------- | ------------------------------------------------------------------------------------- |
| editor→server | `document`       | `path`, `text`                                                                        |
| editor→server | `configuration`  | `values`: an array of `{ key, value, source }`                                        |
| editor→server | `cursor`         | `line` (1-based), `fraction` (0..1)                                                   |
| server→editor | `open`           | `path`: an absolute path inside the source directory                                  |
| server→editor | `ready`          | `sessionId`, `url`                                                                    |
| server→editor | `error`          | `stage`, `message`, optional `clientVersion`, `serverVersion`                         |
| editor→server | `export`         | `path`, `text`, `destination`, `format` (`pdf`/`html`), optional `browser`, `options` |
| server→editor | `exportProgress` | `stage`, `fraction`                                                                   |
| server→editor | `exportResult`   | `outcome` (`written`/`cancelled`), `path`, `format`                                   |
| editor→server | `exportCancel`   | none; answers one `exportResult`, or `error` when no editor job runs                  |
| server→editor | `diagnostics`    | `lines`: the reason lines, already reduced and ordered                                |

Every message carries `editorProtocolVersion` as its second field. The version
is read before the message union is applied, so a mismatch reports both versions
as a value rather than as a decode failure.

The `diagnostics` frame arrives after a render whose reason set changed, and
after a level change. Its lines are the clauses the printing surfaces print:
the summary alone at `summary`; the summary, one line per document-level cause,
and the identity lines at `full`. A clean document and `off` send nothing. It is
never an `error` and never ends a session, and both adapters suppress an
identical consecutive set.

## Stages

`error.stage` is a closed set: `bind`, `protocol`, `render`, `client`, `config`, `export`.
`bind` reports a listener that could not start. `protocol` reports a frame that
does not decode. `render` reports a document that could not be rendered.
`client` reports a failed page build. `config` reports a configuration value the
server rejected; the message names the key, the expected value, the received
value, and the exact source spelling. `export` reports a refused or failed
export; the message names the stage or the asset that failed.

## Configuration

The `configuration` frame carries only keys whose value class is server-owned
(`render` or `page-display`), whose resolved source is not `default`, and whose
value is not `null`. The array is in declaration order. A frame replaces the
server's configuration cell rather than merging into it, so an omitted key means
the declaration's default.

`source` is the exact carrier spelling: `default`, `setup:<dotted key>`,
`g:markdown_viewer_<name>`, or `g:mkdp_<name>`. The server re-validates every
value against the same declaration the adapters read and answers one
`config`-stage `error` when a value is rejected.

`value` is an unknown envelope field. The adapter only encodes it; the server is
the authority on its shape.

Recorded deviation: Decision B names `values` as
`array<{ key: string, value: <json>, source: string }>`. The codec generator
supports only scalar field kinds, so the schema keeps `values` as
`Schema.Unknown` and the generated wire table marks it `json`. The server checks
that `values` is an array and rejects any other shape with one `config`-stage
error before validation.

## Cursor

The `cursor` frame carries the 1-based editor line and the cursor's fraction
inside the editor window:

```
fraction = (winline() - 1) / max(1, winheight() - 1)
```

The fraction is clamped to `0..1`; folds and wrapped lines count as screen
lines, and a one-line window yields `0`. The frame carries no sequence. The
server mints the page cursor's `seq` from the document it last rendered, so no
adapter names a page sequence.

## Open

`open` is the first server-to-editor frame that acts on the editor. It names one
absolute path, already resolved against the source file's directory by the
server, and carries no window, tab, line, or placement instruction. The adapter
opens it with its own command in a split beside the current window, so the
source buffer stays displayed and the row's autocmds stay live. A frame that
names no readable regular file is not sent at all, so the adapter needs no error
branch. `EDITOR_PROTOCOL_VERSION` stays `1`.

## Export

An export request carries the source buffer, its path, the destination the
adapter's own path handling resolved, and the closed format pair. It needs no
preview row: the server accepts it before `ready`, and an editor with no page
still answers it. `path` is never empty, because both adapters refuse an unnamed
buffer before they send.

`options` is an envelope of `{ key, value, source }` in declaration order. It
carries the six `export.*` keys, `theme.print`, `theme.code_light`, and
`theme.code_dark`. The seven `export.*`/print keys are class `process`, so the
configuration frame never admits them; the two code themes are class
`page-display` and ride both the configuration frame and this envelope, which is
why the exported document's code theme agrees with the live page's for one
editor. The server re-validates the envelope against the same declaration and
answers one four-field `config`-shaped rejection when a value is wrong.
`browser` is the configured `browser.name`, read as an absolute path to an engine
executable; the configuration frame cannot carry it because its class is
`editor`. A custom markdown CSS may override theme tokens; that cascade is the
reader's choice. A custom code CSS is not fetched or inlined by export, so an
exported document ignores it. The page carrier also sends its two resolved code
slots beside the envelope, on the page wire's `export` frame; the editor carrier
sends none, so an editor export keeps the envelope's value.

`exportProgress` reports one stage from the closed set `discover`, `launch`,
`build`, `load`, `print`, `write`, `teardown`, with a monotonic fraction in
`0..1`. Reports are coalesced to at most one per 33 ms window and one per stage
change. `exportResult` closes the job: `written` names the file, and `cancelled`
names the destination that was not written. There is no job id, because at most
one export runs; the adapter keys on the tag and the stage.

`exportCancel` is out of band: the adapter sends it without waiting for a
progress frame. The server stops the job the editor itself started, leaves no
destination file and no temporary file, and answers one `exportResult` with
`outcome: cancelled`. With no editor job running the answer is
`error{stage:"export", message:"Markdown Viewer: no export is running."}`, which
is also what a second cancel gets once the first has been signalled; a page
export running in the same session is left alone, because its frames belong to
the page.

## Version output

The adapter need not parse the ready frame for versions. Run the server with the
`version` command and read three lines in this order:

```
package <package version>
bun <Bun version>
wire <EDITOR_PROTOCOL_VERSION>
```

The command opens no socket, reads no frame, writes no log file, and exits `0`.
A value that cannot be resolved prints one message and exits `1`.

## Health report

`:checkhealth markdown-viewer` in Neovim and `:MarkdownViewerHealth` in Vim print
the same eight fields in this order:

1. `discovery`
2. `server`
3. `package`
4. `bun`
5. `wire`
6. `opener`
7. `ports`
8. `floor`

Each failing field is followed by its own `fix:` line. The values come from
discovery, the `version` command, the configuration, the session table and the
floor check; no health value travels on the wire.

## Page handshake

The page protocol lives in `docs/protocol.md`. The adapter gives the page its
address and never speaks the page protocol itself. A test observer may connect
to `<url>/ws`, send `{"_tag":"hello","protocolVersion":1}` and
`{"_tag":"ack"}`, and expect `session` and `cursor` members.

## Evidence

- `bun run editor:conformance` replays the start, cursor, configuration and
  session cases against both editors.
- `bun run editor:protocol` runs a second adapter written from this document and
  observes the page receive `session` and `cursor`.
- `bun run editor:health` compares both health reports with the field order.
- `bun run editor:sessions` runs both editors against real servers.
- `bun run editor:export` replays the shared destination case table through both
  adapters.

## Version rule

```version-rule
Additive changes keep the version at 1 and must be listed in the same commit:
- a new message member
- a new message tag
- a new literal value in a closed set

Breaking changes require a version bump:
- a renamed field
- a retyped field
- a removed field
- a moved golden byte
```
