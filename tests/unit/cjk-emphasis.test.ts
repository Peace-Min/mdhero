import { describe, expect, it, vi } from "vitest";

vi.mock("dompurify", () => ({ default: { sanitize: (html: string) => html } }));

import { render } from "../../src/lib/renderer/pipeline";

const inner = (md: string) => render(md).replace(/^<p[^>]*>|<\/p>\s*$/g, "");

// CommonMark only closes `**` after punctuation when a space or punctuation
// follows, but Korean, Japanese and Chinese put no space there.
describe("emphasis next to Korean, Japanese and Chinese text", () => {
  it("closes after punctuation when a letter follows", () => {
    expect(inner("**100%**로")).toBe("<strong>100%</strong>로");
    expect(inner("**(주)**가")).toBe("<strong>(주)</strong>가");
    expect(inner('이것은 **"중요"**는')).toBe("이것은 <strong>&quot;중요&quot;</strong>는");
    expect(inner("**注意！**请看")).toBe("<strong>注意！</strong>请看");
    expect(inner("~~(삭제)~~는")).toBe("<s>(삭제)</s>는");
  });

  it("opens before punctuation when a letter precedes", () => {
    expect(inner("이것은**(중요)**합니다")).toBe("이것은<strong>(중요)</strong>합니다");
  });

  it("leaves everything else to CommonMark", () => {
    expect(inner("**100%**of")).toBe("**100%**of");
    expect(inner("a**(b)**c")).toBe("a**(b)**c");
    expect(inner("**중요 **는")).toBe("**중요 **는");
    expect(inner("변수_(이름)_값")).toBe("변수_(이름)_값");
    expect(inner("3 * 4 * 5개")).toBe("3 * 4 * 5개");
  });
});
