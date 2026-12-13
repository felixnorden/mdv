# Preview protocol v1

The preview server and the page exchange JSON frames over one WebSocket at
`/ws` on the same loopback origin. `PROTOCOL_VERSION` in
`packages/core/src/protocol.ts` is `1`. Every message has one conformance test
and one golden encoded frame; the version rule below separates an additive
change from a breaking one.

Export rides the same wire in both directions: the page asks for one file, its
server reports the exporter's stages, then one result. The editor wire carries
the same conversation beside it, so the exporter has one entry point and two
carriers (`docs/editor-protocol.md`).

## Encoding

The page wire is JSON in both directions. Both ends build Effect's RPC layer with
`RpcSerialization.layerJson` (`packages/app/src/client/transport.ts`,
`packages/app/src/server.ts`), and every server message is encoded by a JSON
schema in `packages/core/src/protocol.ts`. The editor wire is one compact JSON
payload and one `0x0A` terminator per frame
(`packages/core/src/editor-frame.ts`).

Binary is rejected on measurement, not preference. Swapping both ends to
`RpcSerialization.layerSchemaBinary` built 152.1 KB gzip, while the JSON build
read 129.5 KB against a 131.7 KB ceiling with 2.2 KB of headroom. A block tree is
mostly HAST, which a schema binary layout falls back on, so the byte win is
compression while the page pays for `effect/encoding/SchemaBinary`. A binary port
would also move the replay capture, the a11y rows that read `_tag` from JSON
frames, and the golden frames. The run is dated 2026-12-08 and recorded in commit
`d6529ea`.

The `undefined` member that raised the question is Shiki's `pre` carrying an
own `data: undefined`. It is dropped at the highlight boundary instead, with two
tests pinning it: the real Shiki path in `highlight.test.ts`, and all 28 fidelity
fixtures. A frame member must therefore be JSON-serializable; the encoder rejects
`undefined` and every other value JSON cannot hold.

## Messages

| Direction | `_tag`            | Fields                                                                                                                                                                                                                                                                                 |
| --------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| client→   | `hello`           | `protocolVersion`                                                                                                                                                                                                                                                                      |
| client→   | `ack`             | none. Readiness only; it triggers nothing.                                                                                                                                                                                                                                             |
| client→   | `requestSnapshot` | none. The only snapshot trigger, sent on mount, reload, retry, and restore.                                                                                                                                                                                                            |
| client→   | `link`            | `href`: the mapped route the page produced (`/local/…`)                                                                                                                                                                                                                                |
| client→   | `export`          | `format`: `pdf` or `html`; optional `codeThemeLight` and `codeThemeDark`, the page's resolved code slots for the print mode                                                                                                                                                            |
| client→   | `exportCancel`    | none. Cancels the one request this connection may have in flight.                                                                                                                                                                                                                      |
| server→   | `ready`           | `protocolVersion`, `title`, `fileName`                                                                                                                                                                                                                                                 |
| server→   | `snapshot`        | `seq`, `title`, `blocks`                                                                                                                                                                                                                                                               |
| server→   | `patch`           | `seq`, `title`, optional `order`, `upserts`, `removed`                                                                                                                                                                                                                                 |
| server→   | `error`           | `stage`, `message`, optional `failureStage`                                                                                                                                                                                                                                            |
| server→   | `session`         | `fileName`, `title`, `showFileName`, `width`, `fontSize`, `markdownCss`, `codeCss`, `scrollMode`, `smoothScroll`, `themeMode`, optional `exportFormat`, optional `canExport`, optional `pageThemeLight`, optional `pageThemeDark`, optional `codeThemeLight`, optional `codeThemeDark` |
| server→   | `cursor`          | `blockId`, `line`, `fraction`, `seq`                                                                                                                                                                                                                                                   |
| server→   | `exportProgress`  | `stage`, `fraction`                                                                                                                                                                                                                                                                    |
| server→   | `exportResult`    | `outcome`, `fileName`, `format`                                                                                                                                                                                                                                                        |

A `WireBlock` is `{ id, hash, kind, range, hast, diagram? }`. `hast` is an
unknown envelope field: the server sends a tree it just built, and the page
guards the shape on arrival. `diagram` appears only for `kind: "diagram"` and
is advisory: the body already carries the reservation, the source, and the one
error line. Its optional `lines` member gives, for each translated line, the
fence line it came from, so a renderer's error is reported against the author's
source. A page that does not know a kind rejects the frame, so ship the page
with the server; a page that knows the kind but receives no payload renders the
body unchanged.

`session` and `cursor` are server-to-page only. `session` carries the live file
name, title, header visibility, width, font size, the two configured stylesheet
addresses, the scroll mode and smooth flag, and the configured theme mode. It
carries no sequence. `cursor.seq` is the document sequence the cursor resolved
against; the page handles both members before its document stale-sequence guard,
and drops a cursor only when `seq` is older than the newest applied document.

`link` carries the route the page's reference rule produced and nothing else: no
resolved path, no line, no options. The server resolves it against its local root
or drops it silently; a page with no editor attached answers nothing.
`PROTOCOL_VERSION` stays `1`.

`export` carries the closed format pair and, additively, the page's two resolved
code slots. The server admits each supplied id through the theme registry for
the print scheme and takes the supplied slot when it is admitted, else the
export envelope's configured value, else the shipped sheet. An older page omits
both fields and keeps the envelope's value. The supplied slots ride beside the
nine-name option envelope and are never merged into it.

`session` carries two optional export members. `exportFormat` is the configured
`export.format`, so the sheet opens on the same default the CLI uses, and a page
that receives no such member opens on `pdf`. `canExport` is `false` for a buffer
with no path: the destination cannot be derived, so the page renders no control.
Neither member is ever sent as a standalone frame.

`session` also carries four optional appearance members: `pageThemeLight` and
`pageThemeDark` are the configured `theme.page_light` and `theme.page_dark`
defaults, and `codeThemeLight` and `codeThemeDark` are the configured
`theme.code_light` and `theme.code_dark` sheet ids. Absent and `null` both mean
"no configured default", so the page falls back to its shipped theme. The page
resolves each slot with one total rule (a pick stamped under the configured
default, else the configured default, else the shipped default). Before the first
member arrives no default is known, so a stamped pick still paints; and the page
never sends the resolution back.

## Export

The page's export conversation has one request in flight per connection, and the
requesting connection is the address: no job id crosses the wire and a result is
never published to another page. A second request while one runs is refused with
an `error` frame naming the running destination and format.

`exportProgress` names one of the exporter's seven stages and a fraction of the
whole run. The stages are `discover`, `launch`, `build`, `load`, `print`, `write`
and `teardown`.
The stages are the editor wire's own list, imported rather than restated. The
fraction never moves backwards; the page clamps it to 0–1 and holds the highest
value it has seen. Frames coalesce to one per 33 ms window, so a fast stage may be
skipped and the last frame before the result may sit below 1.

`exportResult` carries `outcome`, the destination's base name and the format. It
is the only message that names a file, and it never names a directory: the page
shows the name and cannot learn a path. A cancelled run answers the same frame
with `outcome: "cancelled"`, no file written, and no temporary file left behind.
A cancel stops the exports its own connection started, and the frames that follow
reach that connection: the running job's result, or `exportResult{cancelled}`
naming the last request when nothing of its own is running. The page cannot cancel
the editor's export, and the editor cannot cancel the page's.

A page export failure arrives as `error` with `stage: "export"`, the exporter's
own stage in `failureStage`, and a message. The page keys its sentence on
`failureStage` and prints the message verbatim when the member is missing or
unknown, so the job's diagnostics never reach the reader. `failureStage` is set
on page export failures only; every other `error` frame keeps its two members.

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

The page baseline table in `packages/core/src/protocol.test.ts` records the
allowed shape at version 1. It moves with the rule's additive clause and with
nothing else: a member added to a baseline tag is listed there in the same
commit, and its golden frame stays byte-identical because the member is optional.

The editor wire keeps `EDITOR_PROTOCOL_VERSION` at `1` on the same rule. Its one
additive tag so far is `diagnostics`; `editor-protocol.test.ts` lists it beside
the pinned baseline.

## Version and handshake

The page sends `hello` with `PROTOCOL_VERSION` when the socket opens. The server
answers `ready` when the versions match. A different version is answered with an
`error` naming both versions, then the socket closes. A frame that does not
decode is answered with an `error` whose `stage` is `protocol`; the socket stays
open.

A version mismatch and a malformed frame are the only close reasons in v1. On
any close the page retries the same address with 250 ms doubling to a 5 s cap
with jitter and no attempt limit, re-sends `hello`, `ack`, and `requestSnapshot`,
and requests a full snapshot. An attempt is counted per connection that delivers
no decoded message, so a server that closes at once still backs off. Liveness is
close-only, so a half-open socket is not detected.

## Sequence

`seq` rides on every document update and is monotonic per session. The page
drops any update whose `seq` is not greater than the last one it applied. First
paint is a `snapshot` with `seq: 1`. After that, each changed document is a
`patch` with `seq` one higher.

`ack` never answers with a frame. `requestSnapshot` is the sole snapshot
trigger; the server answers with the current snapshot at the next `seq`.

## Order

`order` is optional on a patch and carries the full id sequence. It appears only
when the id sequence changed: an insert, a delete, or a reorder. A one-paragraph
edit omits `order`, and the page keeps its current order. A full-order payload
for a large document cannot meet the 8 KB patch budget (~84 KB for 10,596 ids),
so it is never sent when the sequence is unchanged.

## Ranges

Block `range` values are snapshot- and upsert-scoped. A snapshot carries every
range. A patch carries the current range of each upserted block only; unchanged
blocks keep the range they had in the snapshot. A consumer that needs current
ranges requests a snapshot. No payload carries a full range map.

## File name

`ready` carries `fileName`: the display basename the app supplies, because the
app is the only layer that sees a path. `snapshot` and `patch` do not carry it.
The `title` stays on `ready`, `snapshot`, and `patch`. The page renders the file
name as text, never as Markdown.

A later `session` member carries the live name and title. It supersedes `ready`'s
values without changing `ready`'s bytes: `ready` keeps its first name, and the
session member follows the member whose text the page shows.
