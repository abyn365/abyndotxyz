import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "../lib/markdown";

describe("Markdown links and images", () => {
  test("escapes quotes in generated URL attributes", () => {
    const html = parseMarkdown('[open](https://example.com/" onmouseover="evil)');

    expect(html).toContain('href="https://example.com/&quot; onmouseover=&quot;evil"');
    expect(html).not.toContain('onmouseover="evil"');
  });

  test("renders unsafe protocols as text instead of links or images", () => {
    const link = parseMarkdown("[open](javascript:alert(1))");
    const image = parseMarkdown('![portrait](data:image/svg+xml,<svg onload="alert(1)">)');

    expect(link).not.toContain('href="javascript:');
    expect(link).toContain("open");
    expect(image).not.toContain("<img");
    expect(image).toContain("portrait");
  });
});
