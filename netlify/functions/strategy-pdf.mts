import chromium from "@sparticuz/chromium";
import puppeteer from "puppeteer-core";

// Builds the shared strategy's PDF with a real desktop Chrome, so a phone gets
// the same pages as a computer. (Phone browsers ignore the page size the print
// styles ask for, and break the layout.) It prints the client's own share page,
// so it can only ever show what that link already shows.

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;

// Only ever this site's own pages: the live address, a deploy preview of it, or local.
function ownOrigin(req: Request): string | null {
  const here = new URL(req.url);
  const site = process.env.URL ? new URL(process.env.URL).hostname : null;
  const preview = process.env.SITE_NAME ? `--${process.env.SITE_NAME}.netlify.app` : null;
  const ours = here.hostname === site || here.hostname === "localhost" || Boolean(preview && here.hostname.endsWith(preview));
  return ours ? here.origin : (process.env.URL ?? null);
}

const say = (status: number, message: string) => new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });

export default async (req: Request) => {
  const query = new URL(req.url).searchParams;
  const token = query.get("token") ?? "";
  const look = query.get("look") === "discovery" ? "discovery" : "plain";
  const origin = ownOrigin(req);
  if (!TOKEN.test(token) || !origin) return say(404, "Not found");

  const onServer = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const browser = await puppeteer.launch({
    args: onServer ? chromium.args : [],
    executablePath: onServer ? await chromium.executablePath() : (process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 1000 });
    const res = await page.goto(`${origin}/s/${token}?look=${look}`, { waitUntil: "networkidle0", timeout: 30_000 });
    if (!res || res.status() === 404) return say(404, "Not found");
    if (!res.ok() || !(await page.$(".dx"))) return say(409, "This strategy isn't ready to download.");
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})));
    });
    const name = (await page.title()).replace(/[^A-Za-z0-9 ._-]+/g, "").trim() || "Brand strategy";
    const pdf = await page.pdf({ printBackground: true, preferCSSPageSize: true, timeout: 30_000 });
    // Streamed, so a large file isn't held to the smaller buffered-response limit.
    return new Response(new Blob([new Uint8Array(pdf)]).stream(), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${name}.pdf"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("strategy-pdf", e);
    return say(500, "The PDF couldn't be made. Please try again.");
  } finally {
    await browser.close();
  }
};
