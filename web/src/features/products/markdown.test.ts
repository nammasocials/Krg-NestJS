import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

const text = (s: string) => ({ t: "text", text: s });

describe("parseMarkdown", () => {
  it("turns lines starting with '- ' into one bullet list", () => {
    expect(parseMarkdown("- one\n- two\n* three")).toEqual([{ t: "ul", items: [[text("one")], [text("two")], [text("three")]] }]);
  });

  it("starts a list right after a paragraph line, and ends it at a blank line", () => {
    const blocks = parseMarkdown("Features:\n- a\n- b\n\nDone");
    expect(blocks.map((b) => b.t)).toEqual(["p", "ul", "p"]);
  });

  it("supports numbered lists and keeps line breaks inside a paragraph", () => {
    expect(parseMarkdown("1. a\n2) b")).toEqual([{ t: "ol", items: [[text("a")], [text("b")]] }]);
    expect(parseMarkdown("line 1\nline 2")).toEqual([{ t: "p", lines: [[text("line 1")], [text("line 2")]] }]);
  });

  it("handles Windows line endings and empty input", () => {
    expect(parseMarkdown("- a\r\n- b")).toHaveLength(1);
    expect(parseMarkdown("  \n\n")).toEqual([]);
  });

  it("does not treat a dash without a space as a bullet", () => {
    expect(parseMarkdown("-5 degrees")[0].t).toBe("p");
  });
});

describe("parseInline", () => {
  it("reads bold, italic and code", () => {
    expect(parseInline("a **b** *c* `d`")).toEqual([
      text("a "),
      { t: "strong", children: [text("b")] },
      text(" "),
      { t: "em", children: [text("c")] },
      text(" "),
      { t: "code", text: "d" },
    ]);
  });

  it("only links http(s) addresses", () => {
    expect(parseInline("[site](https://example.com/x)")).toEqual([{ t: "link", href: "https://example.com/x", children: [text("site")] }]);
    expect(parseInline("[bad](javascript:alert(1))")).toEqual([text("[bad](javascript:alert(1))")]);
    expect(parseInline("see https://a.com/b.")).toEqual([
      text("see "),
      { t: "link", href: "https://a.com/b", children: [text("https://a.com/b")] },
      text("."),
    ]);
  });

  it("keeps raw HTML as plain text", () => {
    expect(parseInline("<script>alert(1)</script>")).toEqual([text("<script>alert(1)</script>")]);
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([{ t: "p", lines: [[text("<img src=x onerror=alert(1)>")]] }]);
  });
});
