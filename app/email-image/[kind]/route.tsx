import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// Branded card image for the "copy for email" feature (see
// copy-email-button.tsx) - email clients don't unfurl Open Graph tags the
// way chat apps do, so instead of relying on that, the facilitator copies
// a small ready-made HTML snippet (an <a> wrapping this <img>) straight
// into their email compose window. Needs to be a plain, universally
// reachable image URL - no CSS relied on by the email client itself,
// since especially Outlook desktop strips almost all of that.
//
// Matches the Figma "Email Link" frame (660x759, a tall card rather than a
// wide banner): the app's ink background with the Ruffle logo sitting
// directly on it, then a rounded --color-panel card (the same token used
// throughout the app) for the heart-eyes emoji to visually break over, a
// huge coral "Hello!", a light subtitle, a full-width hairline, and a
// solid coral "Let's go" pill. Rendered at 2x (1200x1380, matching the
// frame's ~0.87 aspect ratio) for retina sharpness against
// copy-email-button.tsx's fixed `width="600"` img.
export const size = { width: 1200, height: 1380 };
export const contentType = "image/png";

const BRAND = "#ff2252";
const INK = "#3f0315";
const PANEL = "#53051c";
const LINE = "#871e35";
const ARROW_WIDTH = 84; // 28px beside 16px text in the tool, scaled to the 48px text here

const SUBTITLES: Record<string, string> = {
  join: "Your link for today's workshop. See you in an hour.",
  present: "Welcome to the session",
  questionnaire: "A few questions before we meet",
};

export function generateStaticParams() {
  return Object.keys(SUBTITLES).map((kind) => ({ kind }));
}

// None of these depend on the request, so read once at module scope
// rather than per-request - see Next's "Using Node.js runtime with local
// assets" docs.
const heroData = await readFile(
  join(process.cwd(), "public/brand/emoji/heart-eyes_3.png"),
  "base64"
);
const heroSrc = `data:image/png;base64,${heroData}`;

const raghero = await readFile(join(process.cwd(), "app/fonts/Raghero-Regular.otf"));

async function loadGoogleFont(font: string, weight: number, text: string) {
  const css = await (
    await fetch(
      `https://fonts.googleapis.com/css2?family=${font}:wght@${weight}&text=${encodeURIComponent(text)}`
    )
  ).text();
  const match = css.match(/src: url\(([^)]+)\) format\('(?:opentype|truetype)'\)/);
  if (!match) throw new Error("failed to resolve Google Font resource");
  const res = await fetch(match[1]);
  return res.arrayBuffer();
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string }> }
) {
  const { kind } = await params;
  const subtitle = SUBTITLES[kind] ?? SUBTITLES.questionnaire;
  const cta = "Let's go";

  // Satori only embeds the glyphs present in the fetched subset - loading
  // it for `subtitle` alone silently dropped letters unique to `cta` (L, g,
  // the apostrophe), so the button fell back to the only other loaded font
  // (Raghero) for that text instead of actually rendering in Inter.
  const interLight = await loadGoogleFont("Inter", 300, `${subtitle} ${cta}`);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          backgroundColor: INK,
          padding: "70px 60px",
        }}
      >
        <svg width={260} height={82} viewBox="0 0 777 243" fill={BRAND}>
          <path d="M197.974 78.2859H256.437V148.897C256.437 183.691 260.751 199.584 270.287 199.584C279.823 199.584 284.137 183.691 284.137 148.897V78.2859H342.601V224.257H290.286L284.137 199.584C281.053 216.026 266.295 226.981 247.204 226.981C208.739 226.981 197.974 209.991 197.974 148.878V78.267V78.2859Z" />
          <path d="M351.437 78.2859H369.903C369.903 36.0934 389.599 16 444.052 16H456.048V40.6722C434.516 40.6722 428.348 52.819 428.348 78.3048H452.472V116.675H428.348V224.294H369.884V116.675H351.418V78.3048L351.437 78.2859Z" />
          <path d="M449.898 78.2859H468.365C468.365 36.0934 488.061 16 542.514 16H554.509V40.6722C532.978 40.6722 526.81 52.819 526.81 78.3048H545.276V116.675H526.81V224.294H468.346V116.675H449.879V78.3048L449.898 78.2859Z" />
          <path d="M554.509 16H612.973V224.275H554.509V16Z" />
          <path d="M764.658 171.923C757.581 207.815 733.269 227 694.501 227C648.032 227 622.187 199.055 622.187 148.897C622.187 104.188 648.032 75.5424 694.501 75.5424C740.969 75.5424 766.814 98.7577 766.814 148.897C766.814 152.189 766.814 155.481 766.512 158.489H680.67C681.294 186.718 685.892 199.603 694.52 199.603C701.596 199.603 705.91 190.843 707.442 171.923H764.676H764.658ZM707.745 133.098C706.213 112.551 701.899 102.958 694.52 102.958C687.141 102.958 682.827 112.551 681.294 133.098H707.764H707.745Z" />
          <path d="M40.0264 164.336V224.276H100.023V156.711C89.0491 164.147 65.5689 169.293 40.0264 164.336Z" />
          <path d="M136.955 121.273C172.034 115.01 189.27 98.2279 189.27 70.6231C189.27 33.9176 158.808 16 96.9578 16H40.0264V74.8045C20.0654 76.4695 4.82944 93.0627 13.4761 104.301C13.4761 104.301 42.259 90.3003 31.8906 113.137C29.4499 118.511 29.885 127.933 33.8962 135.993C35.826 139.872 38.9857 143.807 43.4699 147.099V147.137C59.6657 158.13 79.2105 156.976 100.061 147.743C127.76 147.743 132.377 209.764 132.377 224.275H193.925C193.925 165.944 172.393 121.273 136.993 121.273H136.955ZM100.458 103.904C95.0279 103.488 70.3863 87.5112 66.8863 78C66.8863 78 88.2166 91.5112 100.023 91.5112V50.1324C119.719 50.1324 129.255 58.6654 129.255 76.602C129.255 94.5385 119.492 105.342 100.458 103.904Z" />
        </svg>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            flex: 1,
            width: "100%",
            marginTop: 50,
            padding: "64px 48px",
            borderRadius: 32,
            backgroundColor: PANEL,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroSrc} alt="" width={510} height={510} style={{ objectFit: "contain" }} />

          <div style={{ display: "flex", fontSize: 140, fontFamily: "Raghero", color: BRAND, marginTop: 16 }}>
            Hello!
          </div>

          <div style={{ display: "flex", fontSize: 38, fontFamily: "Inter", fontWeight: 300, color: "#ffffff", textAlign: "center", marginTop: 12 }}>
            {subtitle}
          </div>

          <div style={{ display: "flex", width: "100%", height: 1, backgroundColor: LINE, marginTop: 56 }} />

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 24,
              marginTop: 56,
              padding: "33px 66px",
              backgroundColor: BRAND,
              borderRadius: 21,
            }}
          >
            <div style={{ fontSize: 48, fontFamily: "Inter", fontWeight: 300, color: INK }}>
              {cta}
            </div>
            {/* The same thin long arrow as the tool's buttons (components/discovery/arrow-icon.tsx), drawn at its own
                110:15 shape - a box of any other shape stretches it when this is rendered to an image. */}
            <svg width={ARROW_WIDTH} height={(ARROW_WIDTH * 15) / 110} viewBox="0 0 110 15" fill="none">
              <path
                d="M0 7.5H107M107 7.5L100 1M107 7.5L100 14"
                stroke={INK}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter", data: interLight, weight: 300, style: "normal" },
        { name: "Raghero", data: raghero, weight: 400, style: "normal" },
      ],
    }
  );
}
