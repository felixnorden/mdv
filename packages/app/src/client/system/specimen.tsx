import type { CSSProperties } from "react";

import { Banner, Toolbar } from "./chrome";
import { Button, Dropdown, Group, IconButton, Segmented, Switch } from "./controls";
import { HashIcon, MoonIcon, PanelIcon } from "./icons";
import { TableOfContents } from "./toc";

const noop = () => {};

const OUTLINE = [
  { id: "specimen-type", text: "Type", level: 2 },
  { id: "specimen-colour", text: "Colour", level: 2 },
  { id: "specimen-buttons", text: "Buttons", level: 2 },
  { id: "specimen-fields", text: "Fields", level: 2 },
  { id: "specimen-chrome", text: "Chrome", level: 2 },
  { id: "specimen-document", text: "Document", level: 2 },
];

const TYPE_STYLES: ReadonlyArray<readonly [string, string, string]> = [
  ["Large title", "--text-large-title", "--leading-large-title"],
  ["Title 1", "--text-title1", "--leading-title1"],
  ["Title 2", "--text-title2", "--leading-title2"],
  ["Title 3", "--text-title3", "--leading-title3"],
  ["Headline", "--text-headline", "--leading-headline"],
  ["Body", "--text-body", "--leading-body"],
  ["Callout", "--text-callout", "--leading-callout"],
  ["Subhead", "--text-subhead", "--leading-subhead"],
  ["Footnote", "--text-footnote", "--leading-footnote"],
  ["Caption 1", "--text-caption1", "--leading-caption1"],
  ["Caption 2", "--text-caption2", "--leading-caption2"],
];

const SWATCHES: ReadonlyArray<readonly [string, string]> = [
  ["Background", "--color-bg"],
  ["Surface", "--color-surface"],
  ["Border", "--color-border"],
  ["Foreground", "--color-fg"],
  ["Muted", "--color-muted"],
  ["Accent", "--color-accent"],
  ["Primary", "--color-primary"],
  ["Warning", "--color-warning"],
  ["Error", "--color-error"],
  ["Success", "--color-success"],
];

/**
 * The system, shown rather than described. Every control is the real primitive;
 * the export and configuration blocks are specifications, marked as such.
 */
export const Specimen = () => (
  <div className="specimen">
    <header className="specimen__section">
      <h1 className="specimen__title">mdv design system</h1>
      <p className="specimen__note">
        The real primitives, every state that can be forced on a static page, and the two surfaces
        the roadmap adds. Reading sizes are in em; chrome sizes are in rem. Every colour comes from
        a token; the palette and its contrast proofs live in daisyui.css and palette.test.ts.
      </p>
    </header>

    <section className="specimen__section" aria-labelledby="specimen-type">
      <h2 className="specimen__title" id="specimen-type">
        Type
      </h2>
      <p className="specimen__note">
        The HIG text styles at the iOS Large sizes. Body is 17px. Nothing below 11px.
      </p>
      <div>
        {TYPE_STYLES.map(([label, size, leading]) => (
          <div className="specimen__type-row" key={label}>
            <span className="specimen__type-label">
              {label} · var({size})
            </span>
            <span style={{ fontSize: `var(${size})`, lineHeight: `var(${leading})` }}>
              Read the document, not the chrome
            </span>
          </div>
        ))}
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-colour">
      <h2 className="specimen__title" id="specimen-colour">
        Colour roles
      </h2>
      <p className="specimen__note">
        Ten roles, two schemes. Text passes 4.5:1; the focus ring passes 3:1.
      </p>
      <div className="specimen__grid">
        {SWATCHES.map(([label, token]) => (
          <div className="specimen__swatch" key={token}>
            <span className="specimen__chip" style={{ background: `var(${token})` }} />
            <span>{label}</span>
            <span className="specimen__caption">var({token})</span>
          </div>
        ))}
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-buttons">
      <h2 className="specimen__title" id="specimen-buttons">
        Buttons
      </h2>
      <p className="specimen__note">
        One prominent button per view. States: default, hover, focus, pressed, disabled, busy.
      </p>
      <div className="specimen__row">
        <Button variant="primary">Export</Button>
        <Button variant="secondary">Save presets</Button>
        <Button variant="plain">Cancel</Button>
        <Button variant="destructive">Delete</Button>
      </div>
      <div className="specimen__row">
        <Button className="is-hover">Hover</Button>
        <Button className="is-focus">Focus</Button>
        <Button className="is-active">Pressed</Button>
        <Button disabled>Disabled</Button>
        <Button aria-busy="true">Exporting…</Button>
      </div>
      <div className="specimen__row">
        <IconButton label="Dark mode" title="Dark mode" pressed onClick={noop}>
          <MoonIcon />
        </IconButton>
        <IconButton label="Line numbers" title="Line numbers" onClick={noop}>
          <HashIcon />
        </IconButton>
        <IconButton label="Settings" title="Settings" onClick={noop}>
          <PanelIcon />
        </IconButton>
        <span className="specimen__caption">
          Icon buttons paint 32px and carry a 44px hit region.
        </span>
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-fields">
      <h2 className="specimen__title" id="specimen-fields">
        Fields
      </h2>
      <div className="specimen__grid">
        <div className="specimen__frame">
          <Segmented
            label="Reading width"
            value="normal"
            options={[
              { value: "narrow", label: "Narrow" },
              { value: "normal", label: "Normal" },
              { value: "wide", label: "Wide" },
            ]}
            onChange={noop}
          />
        </div>
        <div className="specimen__frame">
          <Dropdown
            label="Page theme"
            name="Page theme"
            value="mdv-light"
            options={[
              { value: "mdv-light", label: "Light" },
              { value: "corporate", label: "Corporate" },
              { value: "garden", label: "Garden" },
            ]}
            onChange={noop}
          />
        </div>
        <div className="specimen__frame">
          <Switch
            label="Line numbers"
            description="Number every line in a fence"
            checked
            onChange={noop}
          />
        </div>
        <div className="specimen__frame">
          <Switch label="Smooth scroll" checked={false} onChange={noop} />
        </div>
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-chrome">
      <h2 className="specimen__title" id="specimen-chrome">
        Chrome
      </h2>
      <p className="specimen__note">
        Toolbar: identity leading, actions trailing. Inspector: two groups, trailing edge. The
        inspector is a column above 64rem and a modal sheet below it.
      </p>
      <div className="specimen__frame">
        <Toolbar
          title="Kitchen Sink"
          fileName="fixtures/kitchen-sink.md"
          actions={
            <>
              <IconButton label="Dark mode" title="Dark mode" onClick={noop}>
                <MoonIcon />
              </IconButton>
              <IconButton label="Line numbers" title="Line numbers" onClick={noop}>
                <HashIcon />
              </IconButton>
              <IconButton label="Settings" title="Settings" onClick={noop}>
                <PanelIcon />
              </IconButton>
            </>
          }
        />
      </div>
      <div className="specimen__frame specimen__frame--inspector">
        <div className="mdv-inspector__head">
          <h3 className="mdv-inspector__title">Settings</h3>
          <IconButton label="Close" onClick={noop}>
            <PanelIcon />
          </IconButton>
        </div>
        <Group title="Appearance" level={4}>
          <Dropdown
            label="Page theme"
            name="Page theme"
            value="mdv-light"
            options={[
              { value: "mdv-light", label: "Light" },
              { value: "mdv-dark", label: "Dark" },
            ]}
            onChange={noop}
          />
        </Group>
        <Group title="Reading" level={4}>
          <Segmented
            label="Font scale"
            value="normal"
            options={[
              { value: "small", label: "Small", content: "A−" },
              { value: "normal", label: "Normal", content: "A" },
              { value: "large", label: "Large", content: "A+" },
            ]}
            onChange={noop}
          />
        </Group>
      </div>
      <div className="specimen__row">
        <Banner>Reconnecting to the preview…</Banner>
        <Banner tone="error">render: boom</Banner>
        <Banner tone="success">Exported to notes.pdf</Banner>
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-outline">
      <h2 className="specimen__title" id="specimen-outline">
        Outline
      </h2>
      <p className="specimen__note">
        The rail floats in the leading gutter. Ticks always show; hover or focus opens the labels. A
        click jumps to the section with the toolbar's clearance.
      </p>
      <div className="specimen__stage">
        <TableOfContents
          entries={OUTLINE}
          activeId="specimen-chrome"
          onNavigate={(id) => {
            document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        />
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-document">
      <h2 className="specimen__title" id="specimen-document">
        Document
      </h2>
      <article className="preview-body specimen__frame">
        <div data-block-id="specimen-h2">
          <h2>A heading in the reading scale</h2>
        </div>
        <div data-block-id="specimen-p">
          <p>
            Body copy uses the session size and the font-scale preset. The measure stays 40rem, so a
            wide frame gives fences and tables more room than prose.
          </p>
        </div>
        <div data-block-id="specimen-list">
          <ul>
            <li>
              List item with <code>inline code</code>
            </li>
            <li>
              <input type="checkbox" defaultChecked readOnly /> A finished task
            </li>
          </ul>
        </div>
        <div data-block-id="specimen-quote">
          <blockquote>A quote keeps its rule and its muted colour.</blockquote>
        </div>
        <div data-block-id="specimen-table">
          <table>
            <thead>
              <tr>
                <th>Option</th>
                <th>Default</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Width</td>
                <td>900px</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div data-block-id="specimen-code">
          <pre>
            <code>{`const measure = "40rem";`}</code>
          </pre>
        </div>
      </article>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-config">
      <h2 className="specimen__title" id="specimen-config">
        Configuration · specification
      </h2>
      <p className="specimen__note">
        Not wired. The rules: related settings share a group; options that affect the document
        belong where the document is; a change that needs a restart says so where the control is.
      </p>
      <div className="specimen__frame">
        <Group title="Document">
          <Switch
            label="Show file name"
            description="Applies immediately"
            checked
            onChange={noop}
          />
          <Dropdown
            label="Theme mode"
            name="Theme mode"
            value="system"
            options={[
              { value: "system", label: "System" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
            onChange={noop}
          />
        </Group>
        <Group title="Rendering">
          <Switch
            label="Allow remote images"
            description="Re-renders the document"
            checked
            onChange={noop}
          />
        </Group>
      </div>
    </section>

    <section className="specimen__section" aria-labelledby="specimen-export">
      <h2 className="specimen__title" id="specimen-export">
        Export · specification
      </h2>
      <p className="specimen__note">
        Not wired. One scoped task, one sheet: format, destination, page setup, then progress with
        cancel. A failure names the asset; a success names the file.
      </p>
      <div className="specimen__frame">
        <Segmented
          label="Format"
          value="pdf"
          options={[
            { value: "pdf", label: "PDF" },
            { value: "html", label: "HTML" },
          ]}
          onChange={noop}
        />
        <div className="specimen__grid">
          <Dropdown
            label="Page size"
            name="Page size"
            value="a4"
            options={[
              { value: "a4", label: "A4" },
              { value: "letter", label: "Letter" },
            ]}
            onChange={noop}
          />
          <Dropdown
            label="Orientation"
            name="Orientation"
            value="portrait"
            options={[
              { value: "portrait", label: "Portrait" },
              { value: "landscape", label: "Landscape" },
            ]}
            onChange={noop}
          />
          <Dropdown
            label="Theme"
            name="Export theme"
            value="mdv-light"
            options={[
              { value: "mdv-light", label: "Light" },
              { value: "mdv-dark", label: "Dark" },
            ]}
            onChange={noop}
          />
        </div>
        <Switch label="Table of contents" checked onChange={noop} />
        <Switch
          label="Link URLs"
          description="Print the target after each external link"
          checked={false}
          onChange={noop}
        />
        <div className="mdv-field">
          <span className="mdv-field__label">Progress</span>
          <div
            className="mdv-progress"
            role="progressbar"
            aria-label="Export progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={40}
            style={{ "--progress": "40%" } as CSSProperties}
          >
            <span />
          </div>
          <div className="specimen__row">
            <Button variant="secondary">Cancel</Button>
            <span className="specimen__caption">Determinate, accurate, cancellable.</span>
          </div>
        </div>
        <Banner tone="error">Export failed: an image could not be loaded.</Banner>
        <Banner tone="success">Exported to notes.pdf</Banner>
      </div>
    </section>
  </div>
);
