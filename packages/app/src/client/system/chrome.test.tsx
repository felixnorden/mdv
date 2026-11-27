import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Banner, Inspector, SkipLink, Toolbar } from "./chrome";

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

  it("hosts exactly one polite live region, before the actions", () => {
    const markup = renderToStaticMarkup(
      <Toolbar title={null} fileName={null} actions={<button type="button">Settings</button>} />,
    );

    expect(markup.match(/aria-live=/gu)).toHaveLength(1);
    expect(markup).toContain('aria-live="polite"');
    expect(markup).not.toContain("<h1");
  });
});

describe("Inspector", () => {
  it("docks as an aside and keeps its id while closed", () => {
    const markup = renderToStaticMarkup(
      <Inspector open={false} modal={false} onClose={noop}>
        <span />
      </Inspector>,
    );

    expect(markup).toContain('<aside id="preview-panel"');
    expect(markup).toContain('data-state="closed"');
    expect(markup).toContain("hidden");
    expect(markup).not.toContain('role="dialog"');
  });

  it("shows the close control and the groups when it is open", () => {
    const markup = renderToStaticMarkup(
      <Inspector open modal={false} onClose={noop}>
        <span>Appearance</span>
      </Inspector>,
    );

    expect(markup).toContain('data-state="open"');
    expect(markup).not.toContain('hidden=""');
    expect(markup).toContain('aria-label="Close"');
    expect(markup).toContain("Appearance");
  });

  it("becomes a labelled modal sheet under 64rem", () => {
    const markup = renderToStaticMarkup(
      <Inspector open modal onClose={noop}>
        <span />
      </Inspector>,
    );

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toMatch(/aria-labelledby="[^"]+"/u);
    expect(markup).toContain('class="mdv-scrim"');
    expect(markup).not.toContain("<aside");
  });

  it("keeps a closed sheet mounted and hidden, without a scrim", () => {
    const markup = renderToStaticMarkup(
      <Inspector open={false} modal onClose={noop}>
        <span />
      </Inspector>,
    );

    expect(markup).toContain('id="preview-panel"');
    expect(markup).toContain('data-state="closed"');
    expect(markup).toContain("hidden");
    expect(markup).not.toContain("mdv-scrim");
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
