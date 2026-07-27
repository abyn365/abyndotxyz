import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export const config = { runtime: "edge" };

export default function handler(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const title = searchParams.get("title") ?? "abyn";
  const sub = searchParams.get("sub") ?? "// building in silence";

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
            <span>abyn.xyz</span>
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
            <span>[0x1] · ONLINE</span>
          </div>
        </div>

        {/* Center Title Block */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            position: "relative",
            zIndex: 2,
          }}
        >
          <div
            style={{
              fontSize: title.length > 20 ? 76 : 94,
              fontWeight: 900,
              color: "#f5f5f5",
              lineHeight: 1,
              letterSpacing: "-0.04em",
              fontFamily: "sans-serif",
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: 24,
              color: "#71717a",
              letterSpacing: "0.02em",
            }}
          >
            {sub}
          </div>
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
            &gt; student dev / indonesia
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
