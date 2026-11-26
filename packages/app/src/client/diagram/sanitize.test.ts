import { describe, expect, it } from "vitest";

import { sanitizeSvg } from "./sanitize.ts";

describe("sanitizeSvg", () => {
  it("drops script-bearing nodes and handler attributes when the markup carries them", () => {
    const cleaned = sanitizeSvg(
      '<svg onload="alert(1)"><script>alert(1)</script><text onclick="x()">A</text></svg>',
    );

    expect(cleaned).not.toBeNull();
    expect(cleaned).not.toContain("<script");
    expect(cleaned).not.toMatch(/\son[a-z]+=/iu);
    expect(cleaned).toContain("<text>A</text>");
  });

  it("drops every image and every non-fragment reference", () => {
    const cleaned = sanitizeSvg(
      '<svg><image href="https://example.com/a.png"></image><use href="#n1"></use><a href="javascript:alert(1)">x</a><a href="#n1">y</a></svg>',
    );

    expect(cleaned).not.toBeNull();
    expect(cleaned).not.toContain("<image");
    expect(cleaned).not.toContain("https:");
    expect(cleaned).not.toContain("javascript:");
    expect(cleaned).toContain("<use");
    expect(cleaned).toContain('href="#n1"');
  });

  it("drops a remote url() inside a style attribute when the markup carries one", () => {
    const cleaned = sanitizeSvg(
      '<svg><rect style="fill:url(https://example.com/x)"></rect><rect style="fill:URL(abc.png)"></rect><rect style="fill:url(#g)"></rect><rect style="fill:var(--pele-bg)"></rect></svg>',
    );

    expect(cleaned).not.toBeNull();
    expect(cleaned).not.toContain("https:");
    expect(cleaned).not.toContain("abc.png");
    expect(cleaned).toContain("url(#g)");
    expect(cleaned).toContain("var(--pele-bg)");
  });

  it("rejects the whole result when the root element is not an svg", () => {
    expect(sanitizeSvg("<div><svg></svg></div>")).toBeNull();
    expect(sanitizeSvg("plain text")).toBeNull();
  });

  it("drops every animation element when the markup carries one", () => {
    const cleaned = sanitizeSvg(
      '<svg><animate attributeName="x"></animate><animateTransform></animateTransform><animateMotion></animateMotion><set></set><rect></rect></svg>',
    );

    expect(cleaned).not.toBeNull();
    for (const name of ["animate", "animateTransform", "animateMotion", "set"]) {
      expect(cleaned, name).not.toContain(`<${name}`);
    }
    expect(cleaned).toContain("<rect");
  });
});
