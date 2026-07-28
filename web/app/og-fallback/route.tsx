import { ImageResponse } from "next/og";

export const runtime = "edge";

// Branded fallback used as the Open Graph image for events with no
// photo. Deliberately a plain Route Handler rather than the special
// opengraph-image.tsx file convention — that convention always wins
// over generateMetadata's own openGraph.images, which would make it
// impossible to prefer a real event photo when one exists. This way
// the event page's generateMetadata explicitly chooses between the
// real photo and this URL, and stays in full control either way.
//
// Satori (what ImageResponse renders through) requires every element
// with children to have `display: flex` explicitly — a real browser
// wouldn't need that, this renderer does.
export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#F4F4F2",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", position: "relative" }}>
          <span
            style={{
              fontSize: 96,
              fontWeight: 300,
              letterSpacing: 6,
              color: "#222222",
            }}
          >
            KUO
          </span>
          <div
            style={{
              position: "absolute",
              right: 0,
              top: -26,
              width: 58,
              height: 8,
              borderRadius: 4,
              backgroundColor: "#222222",
              display: "flex",
            }}
          />
        </div>
        <div style={{ display: "flex", marginTop: 20, fontSize: 28, color: "#6E6C68" }}>
          Campus, all in one place.
        </div>
      </div>
    ),
    { width: 1200, height: 630 }
  );
}
