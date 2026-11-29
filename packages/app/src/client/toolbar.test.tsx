import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Toolbar } from "./system/chrome";

const noop = () => {};

const actions = <button type="button">Settings</button>;

describe("Toolbar's primary", () => {
  it("renders no primary when the shell gives it none", () => {
    const markup = renderToStaticMarkup(
      <Toolbar title="Kitchen Sink" fileName="a.md" actions={actions} />,
    );

    expect(markup).not.toContain("Export");
    expect(markup).not.toContain("mdv-button--primary");
  });

  it("renders one primary with the sheet's disclosure attributes", () => {
    let opens = 0;
    const markup = renderToStaticMarkup(
      <Toolbar
        title="Kitchen Sink"
        fileName="a.md"
        actions={actions}
        exportAction={{
          expanded: false,
          onOpen: () => {
            opens += 1;
          },
        }}
      />,
    );

    expect(markup.match(/mdv-button--primary/gu)).toHaveLength(1);
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('aria-controls="preview-export"');
    expect(markup).toContain('data-export-toggle="true"');
    expect(markup).toContain(">Export<");
    expect(markup.indexOf("Settings")).toBeLessThan(markup.indexOf("Export"));
  });
});

describe("Toolbar's primary does not join the icon buttons", () => {
  it("leaves the three icon buttons as icon buttons", () => {
    const markup = renderToStaticMarkup(
      <Toolbar
        title={null}
        fileName={null}
        actions={
          <>
            <button type="button" className="mdv-button--icon" aria-label="Dark mode" />
            <button type="button" className="mdv-button--icon" aria-label="Line numbers" />
            <button type="button" className="mdv-button--icon" aria-label="Settings" />
          </>
        }
        exportAction={{ expanded: true, onOpen: noop }}
      />,
    );

    expect(markup.match(/mdv-button--icon/gu)).toHaveLength(3);
    expect(markup.match(/mdv-button--primary/gu)).toHaveLength(1);
  });
});
