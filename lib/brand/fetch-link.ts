import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// Fetches a web page for use as a brand-strategy source and reduces it to
// plain text. Runs on the server from a facilitator-only action, but still
// refuses private and internal addresses so it can't be pointed at the
// network the app runs on.

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_CHARS = 80_000; // keeps one page from swamping every section's prompt
const MAX_SITE_CHARS = 160_000; // same idea for a whole site
const MAX_SITE_PAGES = 25;
const SITE_DEADLINE_MS = 22_000; // stay inside a server action's time limit
const CONCURRENCY = 5;
const MAX_REDIRECTS = 4;
const TIMEOUT_MS = 15_000;

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === "::1" || v === "::" || v.startsWith("fe80") || v.startsWith("fc") || v.startsWith("fd")) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    return mapped ? isPrivateAddress(mapped[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

async function assertPublic(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https links can be added.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new Error("That address is private, so it can't be fetched.");
  }
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new Error("That address is private, so it can't be fetched.");
  }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', ndash: "-", mdash: "-", hellip: "..." };

function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

function htmlToText(html: string): { title: string; text: string } {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const description = decodeEntities(
    /<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']*)["']/i.exec(html)?.[1] ?? ""
  ).trim();
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(nav|footer)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  const text = decodeEntities(body)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, text: [description, text].filter(Boolean).join("\n\n") };
}

export interface FetchedLink {
  url: string;
  title: string;
  text: string;
  wordCount: number;
  pages: number;
  note: string | null;
}

interface Page {
  url: string;
  title: string;
  text: string;
  html: string | null; // kept so links can be followed
}

function parseUrl(raw: string): URL {
  try {
    return new URL(/^[a-z]+:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new Error("That doesn't look like a web address.");
  }
}

async function fetchPage(start: URL): Promise<Page> {
  let url = start;
  let res: Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { "user-agent": "Mozilla/5.0 (compatible; StudioRuffleBot/1.0)", accept: "text/html,text/plain,application/pdf;q=0.9,*/*;q=0.1" },
    });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) {
      url = new URL(next, url);
      continue;
    }
    break;
  }
  if (!res || (res.status >= 300 && res.status < 400)) throw new Error("That link redirected too many times.");
  if (!res.ok) throw new Error(`The site returned an error (${res.status}). It may block automated readers.`);

  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) throw new Error("That page is too large to read.");
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) throw new Error("That page is too large to read.");

  const type = (res.headers.get("content-type") ?? "").toLowerCase();
  if (type.includes("pdf") || /\.pdf$/i.test(url.pathname)) {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(buf);
    const result = await pdfText(pdf, { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join("\n\n") : result.text;
    return { url: url.toString(), title: "", text: text.trim(), html: null };
  }
  if (type.includes("html") || type === "") {
    const html = new TextDecoder("utf-8").decode(buf);
    return { url: url.toString(), ...htmlToText(html), html };
  }
  if (type.startsWith("text/")) {
    return { url: url.toString(), title: "", text: new TextDecoder("utf-8").decode(buf).trim(), html: null };
  }
  throw new Error(`Can't read ${type.split(";")[0]} links. Use a web page or a PDF.`);
}

// --- following a site -----------------------------------------------------

const SKIP_EXTENSIONS = /\.(jpe?g|png|gif|webp|svg|ico|avif|mp4|mov|webm|mp3|wav|zip|gz|css|js|json|xml|woff2?|ttf|eot|docx?|xlsx?|pptx?)$/i;

function sameSite(a: string, b: string): boolean {
  return a.replace(/^www\./, "") === b.replace(/^www\./, "");
}

// Query strings and fragments are dropped so calendars, filters and tracking
// parameters can't produce endless "different" pages.
function normalise(u: URL): string {
  const copy = new URL(u.toString());
  copy.hash = "";
  copy.search = "";
  copy.hostname = copy.hostname.replace(/^www\./, "");
  return copy.toString().replace(/\/$/, "");
}

function linksIn(html: string, base: URL): URL[] {
  const out: URL[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["']/gi)) {
    const href = decodeEntities(m[1]).trim();
    if (/^(mailto|tel|javascript|data):/i.test(href)) continue;
    try {
      const u = new URL(href, base);
      if ((u.protocol === "http:" || u.protocol === "https:") && sameSite(u.hostname, base.hostname) && !SKIP_EXTENSIONS.test(u.pathname)) out.push(u);
    } catch {
      /* ignore malformed links */
    }
  }
  return out;
}

async function disallowedPaths(origin: URL): Promise<string[]> {
  try {
    const res = await fetch(new URL("/robots.txt", origin), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const lines = (await res.text()).split(/\r?\n/);
    const paths: string[] = [];
    let applies = false;
    for (const line of lines) {
      const [k, ...rest] = line.split(":");
      const key = k.trim().toLowerCase();
      const value = rest.join(":").split("#")[0].trim();
      if (key === "user-agent") applies = value === "*";
      else if (applies && key === "disallow" && value) paths.push(value);
    }
    return paths;
  } catch {
    return [];
  }
}

async function sitemapUrls(origin: URL): Promise<URL[]> {
  try {
    const res = await fetch(new URL("/sitemap.xml", origin), { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const xml = await res.text();
    const out: URL[] = [];
    for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
      try {
        const u = new URL(decodeEntities(m[1]));
        if (sameSite(u.hostname, origin.hostname) && !/\.xml$/i.test(u.pathname) && !SKIP_EXTENSIONS.test(u.pathname)) out.push(u);
      } catch {
        /* ignore */
      }
    }
    return out;
  } catch {
    return [];
  }
}

// Reads the start page, then pages it links to (and the sitemap, if there is
// one) on the same site, nearest first, until the page limit or time runs out.
async function crawlSite(start: URL): Promise<{ pages: Page[]; note: string | null }> {
  const first = await fetchPage(start);
  const pages: Page[] = [first];
  const origin = new URL(first.url);
  const blocked = await disallowedPaths(origin);
  const allowed = (u: URL) => !blocked.some((p) => u.pathname.startsWith(p));

  const seen = new Set<string>([normalise(start), normalise(origin)]);
  const queue: URL[] = [];
  const add = (u: URL) => {
    const key = normalise(u);
    if (seen.has(key) || !allowed(u)) return;
    seen.add(key);
    queue.push(u);
  };
  if (first.html) linksIn(first.html, origin).forEach(add);
  (await sitemapUrls(origin)).slice(0, 200).forEach(add);

  const deadline = Date.now() + SITE_DEADLINE_MS;
  const bodies = new Set<string>([first.text.slice(0, 500)]);
  let failed = 0;
  let timedOut = false;

  while (queue.length && pages.length < MAX_SITE_PAGES) {
    if (Date.now() > deadline) {
      timedOut = true;
      break;
    }
    const batch = queue.splice(0, Math.min(CONCURRENCY, MAX_SITE_PAGES - pages.length));
    const results = await Promise.allSettled(batch.map((u) => fetchPage(u)));
    for (const r of results) {
      if (r.status === "rejected") {
        failed++;
        continue;
      }
      const page = r.value;
      const fingerprint = page.text.slice(0, 500);
      if (page.text.length < 80 || bodies.has(fingerprint)) continue; // empty, or the same page again
      bodies.add(fingerprint);
      pages.push(page);
      if (page.html) linksIn(page.html, new URL(page.url)).forEach(add);
    }
  }

  const notes: string[] = [];
  if (timedOut) notes.push("It ran out of time, so only the pages read so far were kept.");
  else if (queue.length > 0 && pages.length >= MAX_SITE_PAGES) notes.push(`There were more pages than the ${MAX_SITE_PAGES}-page limit, so the rest were left out.`);
  if (failed) notes.push(`${failed} page${failed === 1 ? "" : "s"} couldn't be read.`);
  return { pages, note: notes.join(" ") || null };
}

export async function fetchLink(rawUrl: string, options: { crawl?: boolean } = {}): Promise<FetchedLink> {
  const start = parseUrl(rawUrl);
  const { pages, note: crawlNote } = options.crawl ? await crawlSite(start) : { pages: [await fetchPage(start)], note: null };

  const limit = options.crawl ? MAX_SITE_CHARS : MAX_CHARS;
  let text =
    pages.length === 1
      ? pages[0].text
      : pages.map((p) => `## ${p.title || p.url}\n${p.url}\n\n${p.text}`).join("\n\n---\n\n");
  const notes: string[] = crawlNote ? [crawlNote] : [];
  text = text.trim();
  if (text.length > limit) {
    text = text.slice(0, limit);
    notes.push("The text was long, so only the first part was kept.");
  }
  const wordCount = text ? text.split(/\s+/).length : 0;
  if (wordCount < 40) notes.push("Very little text came through. The site may load its content with scripts, or block automated readers.");
  return { url: pages[0].url, title: pages[0].title, text, wordCount, pages: pages.length, note: notes.join(" ") || null };
}
