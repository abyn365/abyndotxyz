import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const config = { runtime: "edge" };

export default async function handler(req: NextRequest) {
  const url = new URL(req.url);
  
  // Extract slug from path (e.g., /api/og/hello -> hello)
  const pathname = url.pathname;
  const slug = pathname.split("/").pop() || "";

  let title = "abyn";
  let sub = "// building in silence";
  let coverImage = "";

  if (slug && slug !== "og" && slug !== "index") {
    try {
      const host = req.headers.get("host") || "localhost:3000";
      const protocol = host.includes("localhost") ? "http" : "https";
      
      const apiRes = await fetch(`${protocol}://${host}/api/blog/${slug}`);
      if (apiRes.ok) {
        const data = await apiRes.json();
        if (data.success && data.post) {
          title = data.post.title;
          sub = data.post.description ? `// ${data.post.description}` : sub;
          coverImage = data.post.coverImage || "";
        }
      }
    } catch (err) {
      console.error("Failed to load post data for dynamic OG image:", err);
    }
  }

  // Resolve cover image to absolute URL
  let resolvedCoverUrl = "";
  if (coverImage) {
    resolvedCoverUrl = coverImage.startsWith("http")
      ? coverImage
      : `https://${req.headers.get("host") || "abyn.xyz"}${coverImage}`;
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          background: "#000000",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          fontFamily: "monospace, ui-monospace, sans-serif",
          position: "relative",
          overflow: "hidden",
          border: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        {/* Stealth pitch-black grid background */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(255, 255, 255, 0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 255, 255, 0.03) 1px, transparent 1px)",
            backgroundSize: "44px 44px",
          }}
        />

        {/* Top Header Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
            zIndex: 2,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 16,
              color: "#a1a1aa",
              letterSpacing: "0.1em",
            }}
          >
            <span style={{ color: "#a855f7", fontWeight: 700 }}>&gt;</span>
            <span>abyn.xyz / {slug || "blog"}</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 13,
              color: "#71717a",
              padding: "6px 14px",
              borderRadius: "9999px",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              background: "rgba(10, 10, 12, 0.8)",
            }}
          >
            <div
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: "#22c55e",
                boxShadow: "0 0 8px #22c55e",
              }}
            />
            <span>[0x1] · ARTICLE</span>
          </div>
        </div>

        {/* Center Content Row */}
        <div
          style={{
            display: "flex",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 40,
            position: "relative",
            zIndex: 2,
          }}
        >
          {/* Main Title & Subtitle */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
              flex: resolvedCoverUrl ? 7 : 10,
            }}
          >
            <div
              style={{
                fontSize: title.length > 30 ? 64 : 76,
                fontWeight: 900,
                color: "#f5f5f5",
                lineHeight: 1.1,
                letterSpacing: "-0.04em",
                fontFamily: "sans-serif",
              }}
            >
              {title}
            </div>
            <div
              style={{
                fontSize: 22,
                color: "#71717a",
                lineHeight: 1.4,
              }}
            >
              {sub}
            </div>
          </div>

          {/* Optional Cover Thumbnail */}
          {resolvedCoverUrl && (
            <div
              style={{
                display: "flex",
                flex: 4,
                height: 260,
                borderRadius: "16px",
                overflow: "hidden",
                border: "1px solid rgba(255, 255, 255, 0.1)",
                boxShadow: "0 20px 40px rgba(0, 0, 0, 0.6)",
              }}
            >
              <img
                src={resolvedCoverUrl}
                alt="Post cover"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
            </div>
          )}
        </div>

        {/* Bottom Footer Row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            position: "relative",
            zIndex: 2,
            borderTop: "1px border-dashed rgba(255, 255, 255, 0.08)",
            paddingTop: 16,
          }}
        >
          <div style={{ fontSize: 14, color: "#a1a1aa" }}>
            &gt; abyn.xyz
          </div>
          <div style={{ fontSize: 13, color: "#71717a" }}>
            0x1 · ABYN
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
