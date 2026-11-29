import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { announceStatus } from "../controls.ts";
import { Button, Dropdown, Group, IconButton, Segmented, Switch } from "./controls";

const noop = () => {};

describe("Button", () => {
  it("defaults to a secondary button that never submits a form", () => {
    const markup = renderToStaticMarkup(<Button>Copy path</Button>);

    expect(markup).toContain('class="mdv-button mdv-button--secondary"');
    expect(markup).toContain('type="button"');
    expect(markup).toContain(">Copy path</button>");
  });

  it("carries one variant class and the small size", () => {
    const markup = renderToStaticMarkup(
      <Button variant="primary" size="sm">
        Export
      </Button>,
    );

    expect(markup).toContain("mdv-button--primary");
    expect(markup).toContain("mdv-button--sm");
    expect(markup).not.toContain("mdv-button--secondary");
  });

  it("keeps the disabled and busy state on the element, not only in CSS", () => {
    const markup = renderToStaticMarkup(
      <Button disabled aria-busy="true">
        Exporting…
      </Button>,
    );

    expect(markup).toContain("disabled");
    expect(markup).toContain('aria-busy="true"');
  });
});

describe("IconButton", () => {
  it("names itself and omits aria-pressed when it is a plain action", () => {
    const markup = renderToStaticMarkup(
      <IconButton label="Close" onClick={noop}>
        <span />
      </IconButton>,
    );

    expect(markup).toContain('aria-label="Close"');
    expect(markup).not.toContain("aria-pressed");
    expect(markup).toContain("mdv-button--icon");
  });

  it("exposes its pressed state and its native tooltip when it toggles", () => {
    const markup = renderToStaticMarkup(
      <IconButton label="Dark mode" title="Dark mode" pressed onClick={noop}>
        <span />
      </IconButton>,
    );

    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('title="Dark mode"');
  });
});

describe("Segmented", () => {
  it("names the group with its legend and presses exactly one segment", () => {
    const markup = renderToStaticMarkup(
      <Segmented
        label="Reading width"
        value="normal"
        dataAttributes={{ "data-preset-axis": "width" }}
        options={[
          { value: "narrow", label: "Narrow" },
          { value: "normal", label: "Normal" },
          { value: "wide", label: "Wide" },
        ]}
        onChange={noop}
      />,
    );

    expect(markup).toContain('<fieldset class="mdv-field">');
    expect(markup).toContain('<legend class="mdv-field__label">Reading width</legend>');
    expect(markup).toContain('data-preset-axis="width"');
    expect(markup.match(/aria-pressed="true"/gu)).toHaveLength(1);
    expect(markup).toMatch(/aria-label="Normal"[^>]*aria-pressed="true"/u);
    expect(markup.match(/aria-label="[^"]+"/gu)?.length).toBe(3);
  });

  it("shows the glyph but keeps the word as the accessible name", () => {
    const markup = renderToStaticMarkup(
      <Segmented
        label="Font scale"
        value="small"
        options={[{ value: "small", label: "Small", content: <span>A−</span> }]}
        onChange={noop}
      />,
    );

    expect(markup).toContain('aria-label="Small"');
    expect(markup).toContain("A−");
    expect(markup).toContain('aria-hidden="true"');
  });
});

describe("Dropdown", () => {
  const render = (disabled = false) =>
    renderToStaticMarkup(
      <Dropdown
        label="Code theme"
        value="github-light"
        dataAttributes={{ "data-theme-select": "light" }}
        options={[
          { value: "github-light", label: "GitHub Light" },
          { value: "light-plus", label: "Light Plus" },
        ]}
        onChange={noop}
        disabled={disabled}
      />,
    );

  it("is a closed disclosure named by its field", () => {
    const markup = render();

    expect(markup).toContain('aria-label="Code theme"');
    expect(markup).toContain('aria-haspopup="listbox"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('data-theme-select="light"');
    expect(markup).toContain('data-value="github-light"');
    expect(markup).toContain(">GitHub Light<");
    expect(markup).toContain("mdv-dropdown__trigger");
  });

  it("keeps its listbox mounted and hidden while closed", () => {
    const markup = render();

    expect(markup).toContain('role="listbox"');
    expect(markup).toMatch(/role="listbox"[^>]*hidden/u);
    expect(markup).toContain('aria-selected="true"');
    expect(markup).toContain('data-option-value="light-plus"');
    expect(markup).toContain("Light Plus");
  });

  it("passes the disabled state to the trigger", () => {
    expect(render(true)).toMatch(/<button[^>]*disabled/u);
  });
});

describe("Group", () => {
  it("titles a section and binds it with aria-labelledby", () => {
    const markup = renderToStaticMarkup(
      <Group title="Appearance">
        <span />
      </Group>,
    );

    expect(markup).toMatch(/<section class="mdv-inspector__group" aria-labelledby="[^"]+"/u);
    expect(markup).toMatch(/<h3 class="mdv-inspector__group-title" id="[^"]+">Appearance<\/h3>/u);
  });
});

describe("Switch", () => {
  it("is a switch with a checked state, named by its label", () => {
    const markup = renderToStaticMarkup(<Switch label="Line numbers" checked onChange={noop} />);

    expect(markup).toContain('role="switch"');
    expect(markup).toContain('aria-checked="true"');
    expect(markup).toMatch(/aria-labelledby="[^"]+"/u);
    expect(markup).toContain(">Line numbers</label>");
    expect(markup).toMatch(/<label[^>]* for="[^"]+"[^>]*>Line numbers<\/label>/u);
  });

  it("describes the setting under its label", () => {
    const markup = renderToStaticMarkup(
      <Switch label="Smooth scroll" description="Animate jumps" checked={false} onChange={noop} />,
    );

    expect(markup).toContain("Animate jumps");
    expect(markup).toContain('aria-checked="false"');
    expect(markup).toMatch(/aria-describedby="[^"]+"/u);
  });
});

describe("announceStatus", () => {
  it("writes the one live region and clears it after four seconds", () => {
    const status = { textContent: null as string | null };
    const scheduled: { readonly callback: () => void; readonly ms: number }[] = [];

    announceStatus(
      {
        status,
        timers: {
          setTimeout: (callback, ms) => {
            scheduled.push({ callback, ms });
            return scheduled.length;
          },
          clearTimeout: noop,
        },
      },
      "Exported to notes.html",
    );

    expect(status.textContent).toBe("Exported to notes.html");
    expect(scheduled[0]?.ms).toBe(4000);

    scheduled[0]?.callback();
    expect(status.textContent).toBe("");
  });

  it("keeps the latest message's clear when a second announcement arrives", () => {
    const status = { textContent: null as string | null };
    const scheduled: (() => void)[] = [];

    const deps = {
      status,
      timers: {
        setTimeout: (callback: () => void) => {
          scheduled.push(callback);
          return scheduled.length;
        },
        clearTimeout: noop,
      },
    };

    announceStatus(deps, "first");
    announceStatus(deps, "second");
    scheduled[0]?.();

    expect(status.textContent).toBe("second");
    scheduled[1]?.();
    expect(status.textContent).toBe("");
  });
});
