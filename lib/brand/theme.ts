// A project's "brand look": the client's fonts and colours, used by the shared
// strategy page and its PDF. Stored as a small JSON file in the project's
// storage folder (no database change), with any uploaded font files beside it.

export type FontSlot = "display" | "body";

export interface FontChoice {
  kind: "default" | "google" | "upload";
  family?: string; // google: the family name
  googleUrl?: string; // google: the stylesheet address, checked when it was chosen
  file?: string; // upload: the storage path
  fileName?: string; // upload: shown in the form
  weight?: number; // display font only
}

export interface Theme {
  display: FontChoice;
  body: FontChoice;
  bg: string; // main surface
  text: string; // text on that surface
  accent: string; // buttons, numbers, rules
}

export const DEFAULT_THEME: Theme = {
  display: { kind: "default" },
  body: { kind: "default" },
  bg: "#3f0315",
  text: "#ffffff",
  accent: "#ff2252",
};

export const HEX = /^#[0-9a-fA-F]{6}$/;
export const GOOGLE_FAMILY = /^[A-Za-z0-9][A-Za-z0-9 ]{0,58}$/;
export const FONT_TYPES: Record<string, string> = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" };
const FORMATS: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };

export const themeFolder = (projectId: string) => `${projectId}/theme`;
export const themePath = (projectId: string) => `${themeFolder(projectId)}/theme.json`;
export const fontExt = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

function cleanFont(raw: unknown, slot: FontSlot): FontChoice {
  const r = (raw ?? {}) as Partial<FontChoice>;
  if (r.kind === "google" && typeof r.family === "string" && GOOGLE_FAMILY.test(r.family) && typeof r.googleUrl === "string" && r.googleUrl.startsWith("https://fonts.googleapis.com/")) {
    return { kind: "google", family: r.family, googleUrl: r.googleUrl, ...(slot === "display" ? { weight: cleanWeight(r.weight) } : {}) };
  }
  if (r.kind === "upload" && typeof r.file === "string" && r.file.includes("/theme/fonts/") && !r.file.includes("..") && FONT_TYPES[fontExt(r.file)]) {
    return { kind: "upload", file: r.file, fileName: String(r.fileName ?? ""), ...(slot === "display" ? { weight: cleanWeight(r.weight) } : {}) };
  }
  return { kind: "default" };
}

function cleanWeight(w: unknown): number {
  const n = Number(w);
  return [300, 400, 500, 600, 700, 800, 900].includes(n) ? n : 700;
}

// Anything stored or sent in is checked here, so a bad value can never reach the page's CSS.
export function normaliseTheme(raw: unknown): Theme {
  const r = (raw ?? {}) as Partial<Theme>;
  return {
    display: cleanFont(r.display, "display"),
    body: cleanFont(r.body, "body"),
    bg: typeof r.bg === "string" && HEX.test(r.bg) ? r.bg.toLowerCase() : DEFAULT_THEME.bg,
    text: typeof r.text === "string" && HEX.test(r.text) ? r.text.toLowerCase() : DEFAULT_THEME.text,
    accent: typeof r.accent === "string" && HEX.test(r.accent) ? r.accent.toLowerCase() : DEFAULT_THEME.accent,
  };
}

function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

const quote = (family: string) => `"${family.replace(/[^A-Za-z0-9 ]/g, "")}"`;

// The CSS that applies a theme to the shared page: palette, fonts and the
// @font-face rules for uploaded files. `fontUrl` says where each upload is served.
export function themeCss(theme: Theme, fontUrl: (slot: FontSlot) => string): { css: string; links: string[] } {
  const t = normaliseTheme(theme);
  const links: string[] = [];
  const faces: string[] = [];
  const custom =
    t.bg !== DEFAULT_THEME.bg || t.text !== DEFAULT_THEME.text || t.accent !== DEFAULT_THEME.accent;

  const vars: string[] = [`--theme-bg:${t.bg}`, `--theme-fg:${t.text}`, `--color-brand:${t.accent}`];
  const printInk = luminance(t.bg) <= luminance(t.text) ? t.bg : t.text;
  vars.push(`--print-ink:${printInk}`);

  if (!custom) {
    // The original Studio Ruffle look, exactly.
    vars.push(
      "--bg:#3f0315", "--fg:#fff", "--fg80:rgba(255,255,255,.8)", "--fg55:rgba(255,255,255,.58)", "--hair:rgba(255,255,255,.12)",
      "--hover:rgba(255,255,255,.1)", "--navbg:rgba(63,3,21,.85)", "--cardline:#6d2d3b", "--card:rgba(83,5,28,.7)", "--cardhover:#53051c",
      "--wash:rgba(83,5,28,.4)", "--logo:#ff2252"
    );
  } else {
    vars.push(
      "--bg:var(--theme-bg)", "--fg:var(--theme-fg)",
      "--fg80:color-mix(in srgb,var(--theme-fg) 82%,transparent)", "--fg55:color-mix(in srgb,var(--theme-fg) 58%,transparent)",
      "--hair:color-mix(in srgb,var(--theme-fg) 14%,transparent)", "--hover:color-mix(in srgb,var(--theme-fg) 10%,transparent)",
      "--navbg:color-mix(in srgb,var(--theme-bg) 85%,transparent)", "--cardline:color-mix(in srgb,var(--theme-fg) 24%,var(--theme-bg))",
      "--card:color-mix(in srgb,var(--theme-fg) 7%,var(--theme-bg))", "--cardhover:color-mix(in srgb,var(--theme-fg) 12%,var(--theme-bg))",
      "--wash:color-mix(in srgb,var(--theme-fg) 5%,transparent)", "--logo:var(--theme-fg)"
    );
  }

  const fontFamily = (slot: FontSlot, fallback: string): string | null => {
    const f = t[slot];
    if (f.kind === "google" && f.family && f.googleUrl) {
      links.push(f.googleUrl);
      return `${quote(f.family)},${fallback}`;
    }
    if (f.kind === "upload" && f.file) {
      const name = slot === "display" ? "ThemeDisplay" : "ThemeBody";
      const ext = fontExt(f.file);
      faces.push(`@font-face{font-family:"${name}";src:url("${fontUrl(slot)}") format("${FORMATS[ext]}");font-weight:100 900;font-display:swap}`);
      return `"${name}",${fallback}`;
    }
    return null;
  };
  const display = fontFamily("display", "sans-serif");
  const body = fontFamily("body", "sans-serif");
  if (display) vars.push(`--font-display:${display}`);
  if (body) vars.push(`--font-sans:${body}`);

  const rules = [`main.share{${vars.join(";")};font-family:var(--font-sans)}`];
  if (display) rules.push(`main.share .font-display{font-weight:${t.display.weight ?? 700}}`);
  return { css: [...faces, ...rules].join("\n"), links };
}
