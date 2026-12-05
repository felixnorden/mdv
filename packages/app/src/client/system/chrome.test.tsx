import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Banner, IssuesCard, Inspector, ReasonTooltip, SkipLink, Toolbar } from "./chrome";

const noop = () => {};

describe("Toolbar", () => {
  it("is the banner landmark with the document identity leading", () => {
    const markup = renderToStaticMarkup(
      <Toolbar
        title="Kitchen Sink"
        fileName="kitchen-sink.md"
        actions={<button type="button">Settings</button>}
      />,
    );

    expect(markup).toContain('<header class="mdv-toolbar" role="banner">');
    expect(markup).toMatch(/<h1 class="preview-title">Kitchen Sink<\/h1>/u);
    expect(markup).toMatch(/<span class="preview-file-name">kitchen-sink\.md<\/span>/u);
    expect(markup.indexOf("Kitchen Sink")).toBeLessThan(markup.indexOf("Settings"));
  });

  it("hosts exactly one polite live region for the page", () => {
    const markup = renderToStaticMarkup(
      <Toolbar title={null} fileName={null} actions={<button type="button">Settings</button>} />,
    );

    expect(markup.match(/aria-live=/gu)).toHaveLength(1);
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain("<h1");
  });
});

describe("Inspector", () => {
  it("floats as a non-modal dialog and keeps its id while closed", () => {
    const markup = renderToStaticMarkup(
      <Inspector open={false} onClose={noop}>
        <span />
      </Inspector>,
    );

    expect(markup).toContain('<div id="preview-panel"');
    expect(markup).toContain('class="mdv-inspector"');
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('data-state="closed"');
    expect(markup).toContain("hidden");
    expect(markup).not.toContain('aria-modal="true"');
    expect(markup).not.toContain("mdv-scrim");
  });

  it("shows the labelled head, Close, and the groups when it is open", () => {
    const markup = renderToStaticMarkup(
      <Inspector open onClose={noop}>
        <span>Appearance</span>
      </Inspector>,
    );

    expect(markup).toContain('data-state="open"');
    expect(markup).not.toContain('hidden=""');
    expect(markup).toMatch(/aria-labelledby="[^"]+"/u);
    expect(markup).toContain('aria-label="Close"');
    expect(markup).toContain("Appearance");
    // Non-modal: the page behind keeps its tab order and no scrim covers it.
    expect(markup).not.toContain('aria-modal="true"');
    expect(markup).not.toContain("mdv-scrim");
  });
});

describe("IssuesCard", () => {
  const view = {
    total: 2,
    lines: [{ reason: "lookup_failed" as const, count: 2 }],
    identityLines: [],
    documentLines: [{ reason: "unknown_provider" as const, known: ["discord"] }],
  };

  it("mounts hidden under its own id while closed", () => {
    const markup = renderToStaticMarkup(<IssuesCard open={false} view={view} onDismiss={noop} />);

    expect(markup).toContain('<div id="preview-issues"');
    expect(markup).toContain('data-state="closed"');
    expect(markup).toContain("hidden");
    expect(markup).toContain(">Issues</h2>");
    expect(markup).not.toContain("mdv-scrim");
  });

  it("lists the cause first and one line per reason at summary", () => {
    const markup = renderToStaticMarkup(<IssuesCard open view={view} onDismiss={noop} />);

    expect(markup).toContain("the mention profile names an unknown provider (known: discord).");
    expect(markup).toContain("the provider did not answer (2)");
    expect(markup.indexOf("unknown provider")).toBeLessThan(markup.indexOf("did not answer"));
  });
});

describe("ReasonTooltip", () => {
  it("is one decorative flat card carrying the reason clause", () => {
    const markup = renderToStaticMarkup(
      <ReasonTooltip reason="lookup_failed">
        <span>token</span>
      </ReasonTooltip>,
    );

    expect(markup).toContain('class="mdv-tooltip-anchor"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain('class="mdv-tooltip"');
    expect(markup).toContain("Not expanded: the provider did not answer.");
    expect(markup).not.toContain("role=");
    expect(markup).not.toContain("id=");
    expect(markup).not.toContain("tabindex");
    expect(markup).not.toContain("title=");
    expect(markup).not.toContain("data-shown");
  });
});

describe("Banner", () => {
  it("is one alert and defaults to the warning role", () => {
    const markup = renderToStaticMarkup(<Banner>Reconnecting…</Banner>);

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('class="mdv-banner"');
  });

  it("names the error tone", () => {
    const markup = renderToStaticMarkup(<Banner tone="error">render: boom</Banner>);

    expect(markup).toContain("mdv-banner--error");
  });
});

describe("SkipLink", () => {
  it("points at the document and is the first tab stop", () => {
    const markup = renderToStaticMarkup(<SkipLink />);

    expect(markup).toContain('href="#preview-document"');
    expect(markup).toContain("Skip to document");
  });
});
