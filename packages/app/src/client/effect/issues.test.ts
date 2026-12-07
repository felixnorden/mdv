// @effect-diagnostics unstableApiUsage:off
// effect/ui* is @stability unstable API: the issues card's fidelity is the experiment.
/**
 * The ported issues card against React's own `IssuesCard`: the same second
 * inspector, under its own heading and with the same reason lines, from the one
 * `diagnosticsView` derivation. Ids are normalised because React generates one
 * per `useId()`; the relations survive.
 */
import { Effect, Schema } from "effect";
import { Html } from "effect/ui/html";
import { TestHost } from "effect/ui/testing";
import { describe, expect, it } from "vitest";

import type * as View from "effect/ui/View";

import type { DiagnosticsView } from "../diagnostics.ts";
import { markupTree, normalizeIds, testNode, type Tree } from "./markup-token.ts";
import { FrameMessage } from "./messages.ts";
import type { Model } from "./model.ts";
import { frameProps } from "./test-frame.ts";
import { initModel } from "./model.ts";
import { issuesCardMarkup } from "./chrome-cases.tsx";
import { ISSUES_ID, ISSUES_TITLE_ID, issuesCardView } from "./view/panel.ts";

const Probe = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>) =>
  Html.component({
    name: "IssuesProbe",
    props: Schema.Struct({}),
    model: Schema.Null,
    message: FrameMessage,
  }).make({ init: () => null, update: ($) => $, view });

const portTree = (view: (h: Html.H<FrameMessage>) => View.Content<FrameMessage>): Promise<Tree> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const root = yield* TestHost.mount(
        Probe((h) => h.div.children(view(h))),
        {},
      );
      const wrapper = root.container.children?.[0];
      const mounted = wrapper === undefined ? undefined : testNode(wrapper)?.children[0];
      if (mounted === undefined) throw new Error("the issues card painted nothing");
      return mounted;
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer())),
  );

/** The reasons `fixtures/mentions-issues.md` produces on today's page. */
const VIEW: DiagnosticsView = {
  total: 3,
  lines: [{ reason: "credentials_missing", count: 3 }],
  identityLines: [],
  documentLines: [],
};

const modelOf = (chrome: "issues" | "none"): Model => {
  const base = initModel(frameProps());
  return { ...base, states: { ...base.states, chrome } };
};

const equal = (react: string, ported: Tree): void => {
  expect(normalizeIds(ported)).toEqual(normalizeIds(markupTree(react)));
};

describe("the issues card", () => {
  it("is React's second inspector, with the same reason lines", async () => {
    const ported = await portTree((h) =>
      issuesCardView(h, { model: modelOf("issues"), view: VIEW }),
    );
    equal(issuesCardMarkup(VIEW), ported);

    expect(ported.attrs["id"]).toBe(ISSUES_ID);
    expect(ported.attrs["role"]).toBe("dialog");
    expect(ported.attrs["data-state"]).toBe("open");
    expect(ported.attrs["hidden"]).toBeUndefined();
    const head = ported.children[0];
    expect(head?.children[0]?.attrs["id"]).toBe(ISSUES_TITLE_ID);
    expect(head?.children[0]?.children[0]?.attrs["text"]).toBe("Issues");
    // One line per reason, in today's words, with the count.
    const lines = ported.children.slice(1);
    expect(lines.map((line) => line.children[0]?.attrs["text"])).toEqual([
      "DISCORD_TOKEN is not set (3)",
    ]);
    for (const line of lines) expect(line.attrs["class"]).toBe("mdv-issues__line");
  });

  it("stays mounted while closed, so the trigger's relation resolves", async () => {
    const ported = await portTree((h) => issuesCardView(h, { model: modelOf("none"), view: VIEW }));

    expect(ported.attrs["data-state"]).toBe("closed");
    expect(ported.attrs["hidden"]).toBe("");
  });
});
