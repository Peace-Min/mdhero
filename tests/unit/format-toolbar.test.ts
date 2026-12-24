import { describe, expect, it } from "vitest";
import {
  insertCodeBlock,
  insertImage,
  insertRule,
  insertTable,
  toggleHeading,
  toggleList,
  toggleQuote,
  type FormatEdit,
} from "../../src/lib/utils/markdown-format";

type Format = (doc: string, selection: { start: number; end: number }) => FormatEdit;

/** Runs a format on text with the selection written as [..] or a caret as |. */
function run(marked: string, format: Format): string {
  const caret = marked.indexOf("|");
  const start = caret >= 0 ? caret : marked.indexOf("[");
  const doc = caret >= 0 ? marked.replace("|", "") : marked.replace("[", "").replace("]", "");
  const end = caret >= 0 ? caret : marked.indexOf("]") - 1;
  const edit = format(doc, { start, end });
  const out = doc.slice(0, edit.start) + edit.text + doc.slice(edit.end);
  const { start: s, end: e } = edit.selection;
  return s === e ? `${out.slice(0, s)}|${out.slice(s)}` : `${out.slice(0, s)}[${out.slice(s, e)}]${out.slice(e)}`;
}

const heading = (level: number): Format => (d, s) => toggleHeading(d, s, level);
const list = (kind: "bullet" | "numbered" | "task"): Format => (d, s) => toggleList(d, s, kind);

describe("heading buttons", () => {
  it("add, change and remove a heading, keeping the caret in place", () => {
    expect(run("one\nti|tle\ntwo", heading(1))).toBe("one\n# ti|tle\ntwo");
    expect(run("# ti|tle", heading(2))).toBe("## ti|tle");
    expect(run("## ti|tle", heading(2))).toBe("ti|tle");
  });

  it("start a heading on an empty line, also at the very start", () => {
    expect(run("|", heading(1))).toBe("# |");
    expect(run("|\ntext", heading(3))).toBe("### |\ntext");
  });

  it("cover every selected line but not the one after a triple-click", () => {
    expect(run("[a\n\nb]", heading(2))).toBe("[## a\n\n## b]");
    expect(run("[a\n]b", heading(1))).toBe("[# a]\nb");
  });

  it("leave a hashtag alone", () => {
    expect(run("#tag|", heading(1))).toBe("# #tag|");
  });
});

describe("list and quote buttons", () => {
  it("make, convert and remove lists", () => {
    expect(run("[a\nb]", list("bullet"))).toBe("[- a\n- b]");
    expect(run("[- a\n- b]", list("numbered"))).toBe("[1. a\n2. b]");
    expect(run("[1. a\n2. b]", list("task"))).toBe("[- [ ] a\n- [ ] b]");
    expect(run("- [x] a|", list("task"))).toBe("a|");
    expect(run("  * a|", list("bullet"))).toBe("  a|");
  });

  it("quote and unquote, blank lines included", () => {
    expect(run("[a\n\nb]", toggleQuote)).toBe("[> a\n> \n> b]");
    expect(run("[> a\n> \n> b]", toggleQuote)).toBe("[a\n\nb]");
  });
});

describe("insert buttons", () => {
  it("image selects the address to type over", () => {
    expect(run("|", insertImage)).toBe("![|](url)");
    expect(run("a [cat]", insertImage)).toBe("a ![cat]([url])");
  });

  it("code block fences the lines, longer than a fence inside", () => {
    expect(run("|", insertCodeBlock)).toBe("```\n|\n```");
    expect(run("[```\nx\n```]", insertCodeBlock)).toBe("````\n[```\nx\n```]\n````");
  });

  it("a rule never turns the line above into a heading", () => {
    expect(run("text|", insertRule)).toBe("text\n\n---\n|");
    expect(run("te|xt\nmore", insertRule)).toBe("text\n\n---\n|\nmore");
    expect(run("text\n|", insertRule)).toBe("text\n\n---\n|");
    expect(run("text\n\n|", insertRule)).toBe("text\n\n---\n|");
    expect(run("|", insertRule)).toBe("---\n|");
  });

  it("a table selects its first header", () => {
    expect(run("|", (d, s) => insertTable(d, s, "Column"))).toBe("| [Column 1] | Column 2 |\n| --- | --- |\n|  |  |\n|  |  |\n");
  });
});
