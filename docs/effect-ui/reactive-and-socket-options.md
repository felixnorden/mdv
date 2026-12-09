---
date: 2026-12-08T23:06:41.000Z
slug: effect-ui
kind: options-analysis
session: qrspi-effect-ui
git_commit: 27e20b0
working_tree: dirty — slice 19 (diagrams and the specimen) is in progress; file references are the working tree's
branch: feat/effect-ui
repository: mdv
status: proposed
inputs:
  - packages/app/src/client/effect/mount.ts
  - packages/app/src/client/effect/update.ts
  - packages/app/src/client/effect/commands.ts
  - packages/app/src/client/effect/socket.ts
  - packages/app/src/client/socket.ts
  - packages/app/src/client/main.tsx
  - packages/app/src/server.ts
  - docs/effect-ui/rubric.md
  - docs/effect-ui/verdict.md
---

# The reactive side and the socket: what we built, and what Effect offers

This note answers two questions. How does the ported arm update the view today, and how does it
connect? Then: which options raise readability, performance and UX, and what each one costs.

It is a proposal after the verdict, not part of the walked plan. The plan is closed. `verdict.md`
records `inconclusive`, the rule leaves React standing, and `check:effect` stays outside `bun run
check` (`src/client/effect/check-effect.test.ts` pins that).

## Corrected after the grilling session

The grilling session of 2026-12-09 checked this note against the working tree and the installed
`effect@4.2.0`. Four claims below were wrong and are corrected in place.

- **Headroom.** "The ported entry is 70.1 KB" and "61 KB" are verdict-run figures from `e4ef36d`.
  The measured entry is 106.7 KB against a 131.7 KB limit, so the headroom is 25.0 KB. The committed
  plan splits that total: 8.0 KB for the atom graph and the regions, 17.0 KB for the transport.
  React measures 115.7 KB of its 116.5 KB limit.
- **SocketServer.** No `SocketServer` implementation ships with `effect@4.2.0`, so
  `layerProtocolSocketServer` and `makeProtocolSocketServer` are unusable as written.
  `RpcServer.makeProtocolWithHttpEffectWebsocket` is the only usable server path: it needs
  `RpcSerialization` only, and it owns the one upgraded connection.
- **Scan count.** Two whole-document derivations per message is a floor, not the count. The count is
  three or four: the two inline calls in `frameView`, plus `withClearedIssues` (`update.ts:208`)
  whenever the issues card is open, plus `withRailKey` (`update.ts:451`) and a second `outlineOf`
  (`mount.ts:280`) on a rail key.
- **`h.lazy`.** Per-block reuse comes from argument identity: `h.lazy` compares `block` and `level` by
  identity (`view/blocks.ts:89`). The `id:hash:level` string (`view/blocks.ts:137`) is the wrapper's
  node key, a separate mechanism.

Two claims are narrowed rather than reversed. The RPC readability win covers the request/response
half only: the document push member is a thin stream of the existing `ServerMessage` union. And the
second endpoint was chosen over a hybrid: frames on `/ws` with RPC only for the commands would need a
second connection and therefore a second reconnect path.

## 1. What runs today

### 1.1 One component owns the whole page

`packages/app/src/client/effect/mount.ts` declares one component, `Frame`. Its Model is
`{ frame, document }` and its message enum is `FrameMessage` (`messages.ts`). Every region — toolbar,
panel, issues card, rail, reading surface, export sheet — is a function called from `frameView`
(`view/frame.ts`), all under the same instance.

Consequences, in the code:

- Every message runs the whole view function. Only the block list is cheap: `blocksView` wraps each
  block in `h.lazy`, which compares `block` and `level` by identity (`view/blocks.ts:89`), so one
  patch rebuilds one block. The `id:hash:level` string (`view/blocks.ts:137`) is the wrapper's node
  key, not the reuse test.
- Two whole-document derivations run on **every** message, because they are called inline in
  `frameView` (`view/frame.ts:38`, `view/frame.ts:45`): `diagnosticsView` over every block, and
  `outlineOf` over every block. The count is three or four: `withClearedIssues` derives diagnostics
  again whenever the issues card is open (`update.ts:208`), and a rail key re-derives the outline in
  `withRailKey` (`update.ts:451`) and again at `mount.ts:280`. The React arm memoizes both
  (`App.tsx:83`, `App.tsx:96`), so a session frame or a panel toggle on `render-1mb` costs the ported
  arm full scans the React arm skips.
- State lives only in the one Model. There is no shared owner, no `reads`, no `subscriptions` call
  anywhere in the ported subtree (`rg subscriptions packages/app/src/client/effect` returns nothing).

### 1.2 Side effects leave as Commands, and land on page globals

`update` is pure. Outbound work is 15 declared `Command`s (`commands.ts`), each calling a `…Here`
function in `infrastructure.ts` that binds `document`, `window`, `sessionStorage` and the media query
itself. `infrastructure.ts` also keeps the counted role list (`infrastructureItems`) that the rubric
scores.

Three things the Model cannot express are done after the fold, in `SettleFrame` (`commands.ts`):

- the scroll anchor: `captureAnchorHere` before the fold (called from the socket edge,
  `socket.ts`), `afterFrame(restoreAnchorHere)` inside the command, one `requestAnimationFrame` later;
- the cursor placement and the diagram draws (`settleDiagrams`, an async import);
- the theme `<link>` swap and the stored card.

### 1.3 The socket is a callback edge shared with the React arm

`packages/app/src/client/socket.ts` is plain TypeScript: a `WebSocket`, a handshake (`hello`, `ack`,
`requestSnapshot`), a jittered retry schedule of 250 ms doubling to a 5 s cap, and a `rehandshake()`
for a back-forward restore. It takes `onOpen`, `onClose`, `onMessage` and writes
`performance.mark("preview:patch")` after `onMessage` returns.

The ported arm wraps it (`effect/socket.ts`) with **three optional callbacks** on top of the
interface: `afterMessage`, `resolveAppearance`, `beforeMessage`. The entry wires all three
(`main.ts:121-155`), and they read `sessionStorage` and `matchMedia` inline. The Model then receives
`FrameMessage.Received`.

`decisions.md` round 5 records why: `Renderer` runs an update inside `root.send`, a first `seam.ts`
had no consumer and folded twice, so the stream seam was deleted rather than deferred. The plan says
"do not reintroduce `seam.ts`" and names the shape it declined: _a `Subscription` emitting messages_.

### 1.4 What the rubric says about this

| dimension                   | current | evidence                                                                        |
| --------------------------- | ------- | ------------------------------------------------------------------------------- |
| 3 — Streams for server push | 1       | `slice-14`: "the connection is the shared callback client; retries stay timers" |
| 4 — No imperative mutation  | 1       | three escape hatches, all `gate-chrome`                                         |
| 6 — Readable decomposition  | 2       | "one fold, one mapper, one block view, one list, one socket edge"               |

Dimension 3's `2` is written out in `rubric.md:58`: "the connection is a stream, its frames are
messages, reconnect and lifecycle are stream state, and the model sees only messages". Today's code
is the `1` row: "lifecycle, reconnect or error handling falls back to callbacks or timers outside
it".

### 1.5 What performance says

`verdict.md` measured patch latency at parity: `render-1mb × patch-latency` 46.1 ms React vs
46.9 ms flex, both within one MAD; heap is the document, identical to the byte. Patch latency and
scroll p95 will not move because a view layer changes shape.

So a performance claim for any option below must come from the harness, not from the argument. The
honest candidates are narrow and named in §3: derived-value reuse (§2.3), and per-region re-render.

## 2. What Effect 4.2.0 offers

All of the following is in the `effect` package already in the catalog (4.2.0). Each is `@stability
unstable`, which the repo already handles per file with the diagnostic pragma and a reason.

| need                        | construct                                                                     | notes                                                                                                                                            |
| --------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stream of socket frames     | `Subscription.make` + `Component.subscriptions`                               | keyed streams, diffed per key, each emission dispatched as a message; `R` joins the component's requirements                                     |
| State shared across regions | `Component.sharedKey` + `reads` + `$.send(Owner, msg)`                        | owner components; a reader takes what it needs, a child writes to its owner                                                                      |
| Atom-based state            | `effect/reactivity`: `Atom.make/writable/readable/family/runtime`             | needs an `AtomRegistry` in context                                                                                                               |
| Atom → component            | `UiAtom.share(atom, { name, schema })`                                        | gives a `reads` key plus `${name}.set` / `${name}.refresh` Commands                                                                              |
| Stream → atom               | `Atom.subscriptionRef`, `Atom.pull`, `Atom.swr`, `Atom.optimistic`            | a `SubscriptionRef` backed atom; stale-while-revalidate; optimistic writes                                                                       |
| Derived values              | `Atom.map`, `Atom.transform`, `Atom.withEquality`, `Atom.family`              | memoized per dependency; this is the `useMemo` the ported arm lacks                                                                              |
| RPC                         | `effect/rpc`: `Rpc.make`, `RpcGroup.make`, `RpcClient.make`                   | success schema may be `RpcSchema.Stream` — a long-lived server push, not a request/response                                                      |
| RPC over a WebSocket        | `Socket.makeWebSocket(url)` → `RpcClient.makeProtocolSocket({ retryPolicy })` | the socket is a service; reconnect and read errors are part of the protocol                                                                      |
| RPC server                  | `RpcServer.makeProtocolWithHttpEffectWebsocket`                               | needs `RpcSerialization` only; the server holds `Socket.Socket` from `request.upgrade` (`server.ts:342`); no `SocketServer` implementation ships |
| Atoms over RPC              | `AtomRpc.Service`                                                             | query atoms for RPC calls, streaming queries, mutation atoms with reactivity-key invalidation                                                    |

Two facts make the socket side cheap:

- `HttpServerRequest.upgrade` already returns `Socket.Socket` (`server.ts:342`), so the server can
  hand that one connection to an RPC protocol without touching Bun's server.
- `BrowserHost.mountEffect`'s requirements are the tree's own, minus the host
  (`BrowserHost.d.ts:200`), so a Layer — `AtomRegistry`, the socket service, a storage/media-query
  service — is provided at the entry, where the repo's invariant says `Effect.provide` belongs.

## 3. Options

Each option states the shape, the files it moves, what it changes for the three goals, the cost and
the proof. They are independent: A and C do not need B, and B does not need A.

### A — The socket becomes a Subscription stream (rubric 3: 1 → 2)

**Shape.** One `PageSocket` service, built by a Layer at the entry: `Socket.makeWebSocket(/ws)`, the
handshake on open, the retry `Schedule`, a `Stream<ServerMessage>`. The frame declares

```ts
subscriptions: () => [
  Subscription.make(
    "socket",
    PageSocket.frames.pipe(
      Stream.map((frame) =>
        FrameMessage.Received({ message: frame.message, appearance: frame.appearance }),
      ),
    ),
  ),
];
```

and the model gains `ConnectionOpened/Closed/Failed` as stream events. `effect/socket.ts`'s three
optional callbacks disappear: appearance resolution becomes a provided service (the entry's
storage/media-query read moves into a Layer the socket service uses), so nothing about the session
is resolved in a callback.

`connectPort` and `connectClient` stop being the ported arm's edge. The React arm keeps
`client/socket.ts` untouched.

**Files.** add `effect/page-socket.ts` (service + Layer + tests with a fake `Socket`); change
`effect/mount.ts` (+`subscriptions`), `effect/messages.ts` (+connection events), `effect/update.ts`
(fold the events), `effect/main.ts` (provide the Layer, drop the callback wiring); delete
`effect/socket.ts` and its callback seam.

**Readability.** The entry loses three optional callbacks and the ambient reads; one service owns
connect, handshake, retry and close. The rubric's own words describe the result.

**Performance.** Neutral to slightly positive: no `root.send` hop from a callback, reconnect delay
computed by the `Schedule` instead of a timer chain. Do not claim a number.

**UX.** Real win: the notice becomes accurate. Today the model counts closes and clears on the next
frame (`update.ts`), so it can say "not connected" but not "retrying in 2 s, attempt 3". A `Schedule`
in the stream yields the delay it is waiting on, and `reconnectSentence` gets a real countdown.

**Cost and risk.** Low. The one hard constraint: `slice-14`'s mark bracket pins `patchAt >= foldAt`
(`effect/socket.ts` writes `preview:fold` after `root.send` returns; `client/socket.ts` writes
`preview:patch` after `onMessage` returns). A ported stream must write both marks itself, in the same
window, or `e2e-effect/patch.spec.ts` fails. This does not reintroduce `seam.ts`: the Stream's only
consumer is the component's own `subscriptions`, and the update stays the one fold site.

**Proof.** `check:effect`; `patch.spec.ts` unchanged; new unit tests over a fake `Socket` covering
retry, close on handshake failure, and `pageshow` rehandshake; reviewer scores dimension 3.

### B — The wire becomes an RPC group (schema-first, no hand-written frames)

**Shape.** `packages/core/src/page-rpc.ts`: `RpcGroup.make` with `document` (success
`RpcSchema.Stream(DocFrame)`), `session`, `cursor`, `link`, `export` (progress as the stream's
elements, result as the exit), `exportCancel` (the settled group narrows this to three members:
`document`, `exportDocument`, `followLink`, and no `exportCancel`). Client: `Socket.makeWebSocket` → `RpcClient.makeProtocolSocket({ retryPolicy })` →
`RpcClient.make(PageRpc)`. Server: build the protocol with
`RpcServer.makeProtocolWithHttpEffectWebsocket` and hand the upgraded request to its `httpEffect`;
the hub stays the fan-out.

**Files.** `core/src/page-rpc.ts` (new), `protocol.ts` (keep for the React arm), `server.ts`
(`serveWebSocket` → protocol), `effect/page-socket.ts` (A's service, now over the RPC client),
`effect/commands.ts` (typed calls instead of `connectPageFrames` hand-off), `main.ts`.

**Readability.** The structural win is the request/response half: `link`, the export conversation
and the version handshake become typed calls with typed failures, so `hello`'s version check becomes
protocol negotiation. The document push stays a stream of the existing `ServerMessage` union, so that
half buys no new type and is not claimed as a readability win.

**Performance.** Neutral. The encoding changes (ndjson envelopes), so any delta must be measured; the
current wire is a compact hand-rolled JSON frame.

**UX.** Typed failures reach the page as failures, not as `error` frames: an export can be cancelled
by interrupting the call, and a stream that dies mid-export is distinguishable from a slow one. This
is where "more readable" and "better UX" actually meet.

**Cost and risk.** High, and the risk is not in the ported arm:

1. **The wire is shared.** The React arm is the arm every measurement compares against
   (`verdict.md`: "both arms stay"). RPC means either a second endpoint (`/ws` for React, `/rpc` for
   the ported arm) — two code paths on the server — or a cutover that changes the golden frames and
   `protocol.test.ts`. Neither is free.
2. **The golden frames pin the encoding** (`protocol.ts`: "Field order is pinned by the committed
   golden frames"). RPC's envelope adds its own tags.
3. **Bundle.** The guard is 114.5 × 1.15 = 131.7 KB; the ported entry measures 106.7 KB, so the
   headroom is 25.0 KB. The committed plan fixes that 25.0 KB as the total entry delta and splits it:
   8.0 KB for the atom graph and the regions, 17.0 KB for the transport. Measure with
   `bun run check:bundle` before anything is built on top.
4. **The server's own tests** (`editor-protocol`, `editor-sessions`, replay fixtures) talk this wire.

**Proof.** A spike first: one RPC (`requestSnapshot` + `document` stream) over `/rpc`, both arms
unchanged, bundle measured. Do not start with the export conversation.

### C — Atoms for the shared state, one component per region (the `useMemo` the port lacks)

**Shape.** Provide `AtomRegistry.layer` at the entry. Move the two whole-document derivations behind
atoms: `issuesAtom = Atom.map(documentAtom, …)`, `outlineAtom = Atom.map(documentAtom, …)`,
`railAtom`, `chromeAtom`. Share them with `UiAtom.share`; split `frameView` into region components
that list only what they read (`toolbar`, `panel`, `issuesCard`, `rail`, `blockList`, `exportSheet`),
with the block list owning `documentAtom`.

**Readability.** Region components with visible contracts, and derived values named once instead of
called per render. This is the rubric's dimension 6 kept at 2 while the frame file stops growing
(`view/specimen.ts` is already 708 lines because the specimen shares the surface).

**Performance.** The concrete, measurable win: `diagnosticsView` and `outlineOf` stop running on a
session frame or a panel toggle, and a session frame stops re-rendering the block list. Measure
`patch-latency` and a new session-frame case on `render-1mb`, against the 10 % guard.

**UX.** Less main-thread jank on a large document while the chrome is used — the case the verdict
never measured, because the chrome slice was not funded.

**Cost and risk.** Medium and mostly mechanical:

- a11y parity: the browser suites select by class and role, so the DOM must stay identical; keyed
  regions must not reorder nodes (`contract.md` rows are the check);
- the settlement Commands (anchor, cursor, focus, sheets) must stay outside the render — atoms make
  that boundary easy to blur, and rubric dimension 4 scores it;
- `UiAtom.share` is unstable and needs the registry Layer; every unit test that mounts the frame
  must provide it, or use `.shared(Key, value)`.

**Proof.** `check:effect` + `check:a11y:port` unchanged; `measure:arms` re-run only if a judged path
moves; the reviewer scores dimensions 4 and 6.

### D — Optimistic writes and stream-backed progress (UX only, additive)

**Shape.** `Atom.optimistic` for the theme choices and the export request; `Atom.swr` for the export
bar's last frame; the reconnect notice as an atom derived from A's connection state.

**Cost and risk.** Low code, high parity risk: the ported arm exists to prove it can match React, and
optimistic writes are behaviour React does not have. Each one needs a divergence row and a browser
assertion, which is what `divergence-debts.md` already prices.

**Verdict.** Adopt only where the server is authoritative and idempotent (theme choice, panel slot).
Never for the document.

### E — Do nothing beyond A

Close rubric 3, leave the rest. The verdict says parity, so C's payoff is unproven by the current
harness, and B's cost lands on the arm being measured against.

## 4. Recommendation

1. **A now.** It is the smallest change that turns the rubric's stated `2` into the code, it kills
   the three-callback seam and the ambient reads in the entry, and it improves the reconnect UX. Two
   files change materially, and the architecturally risky part (`seam.ts`) stays deleted because the
   Stream's consumer is the component's own `subscriptions`.
2. **Then C, measured.** It is the only option with a plausible performance win (`patch-latency` is
   at parity, but session-frame and chrome work is not memoized in the port). Do it region by
   region, one slice, with `check:effect` and `check:a11y:port` as the gate.
3. **B last, as a spike, behind a second endpoint.** The RPC shape is the right long-term wire, and
   it is the wrong first move while the React arm still owns `/ws` and the golden frames. A
   one-RPC spike proves the transport, the `SocketServer` seam and the bundle cost before any
   conversation is rewritten.
4. **D only as divergences with prices**, never as an unmeasured rewrite.

The order protects what the branch already proved: parity on the judged paths, and a rubric score
taken slice by slice against fixed anchors.

## 5. Open decisions

| #   | decision                                                                    | why it matters                                                    |
| --- | --------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | Does the ported arm keep sharing `client/socket.ts`, or own its socket?     | A requires owning it; the React arm keeps its own copy regardless |
| 2   | Is `render-1mb` session-frame / panel-toggle latency a judged path?         | C has no proof without a measured case                            |
| 3   | If B is taken, second endpoint (`/rpc`) or cutover with the React arm?      | The cutover rewrites the golden frames and the shared wire        |
| 4   | Who owns the marks when the socket moves? (`preview:fold`, `preview:patch`) | `slice-14`'s bracket and `patch.spec.ts` depend on the window     |
