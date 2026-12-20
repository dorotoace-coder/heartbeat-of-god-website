import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const dynamic = "force-static";

export async function GET() {
  const logo = await readFile(join(process.cwd(), "public/hbg-logo-premium.png"));
  return new ImageResponse(
    <div style={{
      width: "100%", height: "100%", display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", color: "#32164c",
      background: "linear-gradient(145deg, #f1eafa, #ffffff 55%, #fff6e5)",
    }}>
      {/* ImageResponse embeds the logo at build time. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="HBG" src={`data:image/png;base64,${logo.toString("base64")}`} width={320} height={169} />
      <div style={{ fontSize: 80, fontWeight: 700, marginTop: 24 }}>Heartbeat of God</div>
      <div style={{ fontSize: 46, color: "#674080", marginTop: 8 }}>A Reason to Live</div>
    </div>,
    { width: 1200, height: 630 },
  );
}
