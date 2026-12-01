import { referenceFor } from "@mdv/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  HastNode,
  isMarkdownRoute,
  toReactProperties,
  type HastNode as HastNodeType,
} from "./hast.tsx";

const markupOf = (tagName: string, properties: Record<string, unknown>): string =>
  renderToStaticMarkup(
    <HastNode
      node={
        {
          type: "element",
          tagName,
          properties,
        } satisfies HastNodeType
      }
    />,
  );

const attribute = (markup: string, name: string): string | undefined => {
  const match = new RegExp(`${name}="([^"]*)"`, "u").exec(markup);
  return match?.[1];
};

const image = (src: string): string => markupOf("img", { src, alt: "" });
const link = (href: string): string => markupOf("a", { href });

describe("reference mapping", () => {
  it("rewrites a relative image source onto the local route", () => {
    expect(attribute(image("images/pixel.png"), "src")).toBe("/local/images/pixel.png");
  });

  it("normalizes ./ and inner ../ segments before mapping", () => {
    expect(attribute(image("./images/pixel.png"), "src")).toBe("/local/images/pixel.png");
    expect(attribute(link("notes/../images/a.png"), "href")).toBe("/local/images/a.png");
  });

  it("drops a relative reference that escapes the root", () => {
    expect(attribute(image("../secret.png"), "src")).toBeUndefined();
    expect(attribute(link("images/../../secret.md"), "href")).toBeUndefined();
  });

  it("drops an absolute filesystem path", () => {
    expect(attribute(image("/etc/passwd"), "src")).toBeUndefined();
  });

  it("drops a percent-encoded escape and normalizes an inner one", () => {
    expect(attribute(image("images/%2e%2e/%2e%2e/secret.png"), "src")).toBeUndefined();
    expect(attribute(image("images/%2e%2e/a.png"), "src")).toBe("/local/a.png");
  });

  it("drops a decoded segment containing / and an invalid encoding", () => {
    expect(attribute(image("images/a%2Fb.png"), "src")).toBeUndefined();
    expect(attribute(image("images/%ZZ.png"), "src")).toBeUndefined();
  });

  it("normalizes backslashes and drops a Windows drive path", () => {
    expect(attribute(image("images\\pixel.png"), "src")).toBe("/local/images/pixel.png");
    expect(attribute(image("C:\\x.png"), "src")).toBeUndefined();
  });

  it("preserves a query and a fragment", () => {
    expect(attribute(image("images/a.png?v=2"), "src")).toBe("/local/images/a.png?v=2");
    expect(attribute(link("notes/a.md#x"), "href")).toBe("/local/notes/a.md#x");
  });

  it("passes a protocol-relative image source", () => {
    expect(attribute(image("//cdn.example.com/x.png"), "src")).toBe("//cdn.example.com/x.png");
  });

  it("passes a remote image source through unchanged", () => {
    expect(attribute(image("https://example.com/x.png"), "src")).toBe("https://example.com/x.png");
  });

  it("passes http, https, mailto, and protocol-relative hrefs through unchanged", () => {
    for (const href of [
      "http://example.com/x",
      "https://example.com/x",
      "mailto:someone@example.com",
      "//cdn.example.com/x",
    ]) {
      expect(attribute(link(href), "href")).toBe(href);
    }
  });

  it("passes a fragment href through unchanged", () => {
    expect(attribute(link("#same-1"), "href")).toBe("#same-1");
  });

  it("passes a data:image/ source through unchanged", () => {
    const src = "data:image/png;base64,AA";
    expect(attribute(image(src), "src")).toBe(src);
  });

  it("drops a javascript: href that reached the mapping", () => {
    expect(attribute(link("javascript:alert(1)"), "href")).toBeUndefined();
  });

  it("maps every reference core emits to itself", () => {
    const value = referenceFor("nested/a.png");

    expect(attribute(image(value), "src")).toBe(value);
  });

  it("refuses a traversal inside a root reference", () => {
    expect(attribute(image("/image-root/../secret"), "src")).toBeUndefined();
    expect(attribute(image("/image-root/a%2Fb.png"), "src")).toBeUndefined();
    expect(attribute(image("/image-root/a\\b.png"), "src")).toBeUndefined();
  });

  it("still drops an authored absolute source", () => {
    expect(attribute(image("/etc/passwd"), "src")).toBeUndefined();
  });

  it("sends an https anchor to a new tab with no opener and no referrer", () => {
    const markup = markupOf("a", { href: "https://example.com/page" });

    expect(attribute(markup, "target")).toBe("_blank");
    expect(attribute(markup, "rel")).toBe("noopener noreferrer");
    expect(attribute(markup, "href")).toBe("https://example.com/page");
  });

  it("sends an http anchor to a new tab and leaves mailto alone", () => {
    const http = markupOf("a", { href: "http://example.com/" });
    const mailto = markupOf("a", { href: "mailto:someone@example.com" });

    expect(attribute(http, "target")).toBe("_blank");
    expect(attribute(http, "rel")).toBe("noopener noreferrer");
    expect(attribute(mailto, "href")).toBe("mailto:someone@example.com");
    expect(attribute(mailto, "target")).toBeUndefined();
    expect(attribute(mailto, "rel")).toBeUndefined();
  });

  it("marks a mapped local Markdown route as an intent", () => {
    const cases = [
      ["doc.md", "/local/doc.md"],
      ["./sub/notes.markdown", "/local/sub/notes.markdown"],
      ["doc.md#part", "/local/doc.md#part"],
      ["doc.md?x=1", "/local/doc.md?x=1"],
    ] as const;

    for (const [href, mapped] of cases) {
      const markup = markupOf("a", { href });

      expect(attribute(markup, "href"), href).toBe(mapped);
      expect(attribute(markup, "data-mdv-link"), href).toBe("markdown");
      expect(attribute(markup, "target"), href).toBeUndefined();
      expect(attribute(markup, "rel"), href).toBeUndefined();
    }
  });

  it("leaves a non-Markdown route, a fragment, a protocol-relative, and an image unmarked", () => {
    const csv = markupOf("a", { href: "data.csv" });
    const fragment = markupOf("a", { href: "#section" });
    const protocolRelative = markupOf("a", { href: "//host/path" });
    const imageMarkup = markupOf("img", { src: "doc.md", alt: "" });
    // React 19 emits a preload link beside an image, so read the image tag itself.
    const imageTag = imageMarkup.slice(imageMarkup.indexOf("<img"));

    expect(attribute(csv, "href")).toBe("/local/data.csv");
    expect(attribute(csv, "data-mdv-link")).toBeUndefined();
    expect(attribute(fragment, "href")).toBe("#section");
    expect(attribute(fragment, "data-mdv-link")).toBeUndefined();
    expect(attribute(protocolRelative, "href")).toBe("//host/path");
    expect(attribute(protocolRelative, "target")).toBeUndefined();
    expect(attribute(protocolRelative, "data-mdv-link")).toBeUndefined();
    expect(attribute(imageTag, "src")).toBe("/local/doc.md");
    expect(attribute(imageTag, "target")).toBeUndefined();
    expect(attribute(imageTag, "rel")).toBeUndefined();
    expect(attribute(imageTag, "data-mdv-link")).toBeUndefined();
  });

  it("leaves an escaping reference with no href and no mark", () => {
    const markup = markupOf("a", { href: "../outside.md" });

    expect(attribute(markup, "href")).toBeUndefined();
    expect(attribute(markup, "data-mdv-link")).toBeUndefined();
  });

  it("matches the Markdown extension case-insensitively on the path only", () => {
    expect(isMarkdownRoute("/local/doc.MD")).toBe(true);
    expect(isMarkdownRoute("/local/doc.md?q=.txt")).toBe(true);
    expect(isMarkdownRoute("/local/doc.md#x.md")).toBe(true);
    expect(isMarkdownRoute("/local/README.md.txt")).toBe(false);
  });
});

describe("generated properties", () => {
  it("maps ariaHidden to aria-hidden", () => {
    const markup = markupOf("span", { ariaHidden: "true" });

    expect(attribute(markup, "aria-hidden")).toBe("true");
  });

  it("maps ariaLabel to aria-label", () => {
    const markup = markupOf("nav", { ariaLabel: "Table of contents" });

    expect(attribute(markup, "aria-label")).toBe("Table of contents");
    expect(markup).not.toContain("ariaLabel");
  });

  it("maps a camelCase data property to a hyphenated attribute", () => {
    const markup = markupOf("section", { dataFootnotes: "" });

    expect(markup).toContain('data-footnotes=""');
    expect(markup).not.toContain("dataFootnotes");
  });

  it("passes SVG geometry", () => {
    const svg = markupOf("svg", {
      viewBox: "0 0 875 2400",
      preserveAspectRatio: "xMinYMin",
    });
    const path = markupOf("path", { d: "M0 0h1v1z" });

    expect(attribute(svg, "viewBox")).toBe("0 0 875 2400");
    expect(attribute(svg, "preserveAspectRatio")).toBe("xMinYMin");
    expect(attribute(path, "d")).toBe("M0 0h1v1z");
  });

  it("keeps a hyphenated data or aria attribute", () => {
    const markup = markupOf("span", { "data-x": "1", "aria-hidden": "true" });

    expect(attribute(markup, "data-x")).toBe("1");
    expect(attribute(markup, "aria-hidden")).toBe("true");
  });

  it("keeps role and xmlns", () => {
    const markup = markupOf("math", { role: "math", xmlns: "http://www.w3.org/1998/Math/MathML" });

    expect(attribute(markup, "role")).toBe("math");
    expect(attribute(markup, "xmlns")).toBe("http://www.w3.org/1998/Math/MathML");
  });

  it("maps the placeholder's data and ARIA attributes to hyphenated names", () => {
    const properties = toReactProperties({
      dataMdvPlaceholder: "",
      dataMdvSource: "a.png",
      dataMdvResolved: "/local/a.png",
      role: "img",
      ariaLabel: "diagram",
      onclick: "x()",
    });

    expect(properties).toMatchObject({
      "data-mdv-placeholder": "",
      "data-mdv-source": "a.png",
      "data-mdv-resolved": "/local/a.png",
      role: "img",
      "aria-label": "diagram",
    });
    expect(properties).not.toHaveProperty("onclick");
  });

  it("maps the HTML spelling of tabindex onto the DOM property", () => {
    // A Shiki fence arrives as `tabindex="0"`; the page must keep it.
    const markup = markupOf("pre", { tabindex: "0", class: "shiki" });

    expect(attribute(markup, "tabindex")).toBe("0");
  });

  it("drops a tabindex outside the two authored values", () => {
    // Raw HTML is on by default, so a document could otherwise reorder the walk.
    const markup = markupOf("pre", { tabindex: "3" });

    expect(attribute(markup, "tabindex")).toBeUndefined();
  });

  it("still drops an event handler and an unknown property", () => {
    const markup = markupOf("span", { onclick: "x()", unknownProp: "y" });

    expect(markup).not.toContain("onclick");
    expect(markup).not.toContain("unknownProp");
  });
});
