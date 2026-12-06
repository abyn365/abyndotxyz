import { describe, expect, test } from "bun:test";
import { createOgImage } from "../lib/og-image";

describe("Open Graph image SVG", () => {
  test("escapes untrusted title, subtitle, and label text", () => {
    const svg = createOgImage({
      title: '<script>alert("x")</script>',
      subtitle: "A & B",
      label: "post <one>",
    });

    expect(svg).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(svg).toContain("A &amp; B");
    expect(svg).toContain("post &lt;one&gt;");
    expect(svg).not.toContain("<script>");
  });

  test("embeds a cover image URL without breaking SVG attributes", () => {
    const svg = createOgImage({
      title: "Post",
      subtitle: "Description",
      label: "post",
      coverImage: 'https://diri.pp.ua/image.png?a="b"&c=d',
    });

    expect(svg).toContain(
      'href="https://diri.pp.ua/image.png?a=&quot;b&quot;&amp;c=d"'
    );
  });
});
