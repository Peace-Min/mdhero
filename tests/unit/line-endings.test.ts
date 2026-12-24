import { describe, expect, it, vi } from "vitest";

vi.mock("dompurify", () => ({ default: { sanitize: (html: string) => html } }));

import { get } from "svelte/store";
import { tabStore } from "../../src/lib/stores/tabs";
import { render } from "../../src/lib/renderer/pipeline";

function edit(content: string, typed: string) {
  const id = tabStore.addTab(`/docs/${Math.random()}.md`, "a.md", content, "");
  tabStore.setEditing(id, true);
  tabStore.updateEditContent(id, typed); // a <textarea> only ever holds \n
  return get(tabStore.tabs).find((t) => t.id === id)!;
}

describe("line endings survive an edit", () => {
  it("keeps a Windows file's", () => {
    expect(edit("a\r\nb\r\n", "ax\nb\n")).toMatchObject({ editContent: "ax\r\nb\r\n", dirty: true });
  });

  it("is not a change when the text is back to what is saved", () => {
    expect(edit("a\r\nb\r\n", "a\nb\n")).toMatchObject({ editContent: "a\r\nb\r\n", dirty: false });
    expect(edit("a\r\nb\nc\n", "a\nb\nc\n")).toMatchObject({ editContent: "a\r\nb\nc\n", dirty: false });
  });

  it("uses the more common one in a mixed file, and never adds \\r to a plain one", () => {
    expect(edit("a\r\nb\r\nc\n", "a\nb\nd\n").editContent).toBe("a\r\nb\r\nd\r\n");
    expect(edit("a\nb\n", "ax\nb\n").editContent).toBe("ax\nb\n");
  });
});

describe("source lines after frontmatter", () => {
  it("count from the top of the file", () => {
    expect(render("---\ntitle: t\n---\n# A\n\ntext\n")).toMatch(/<h1[^>]*data-source-line="3"[\s\S]*<p[^>]*data-source-line="5"/);
    expect(render("---\r\ntitle: t\r\n---\r\n# A\r\n")).toContain('data-source-line="3"');
    expect(render("# A\n")).toContain('data-source-line="0"');
  });
});
