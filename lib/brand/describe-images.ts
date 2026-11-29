import "server-only";
import { toAU } from "./au";
import type Anthropic from "@anthropic-ai/sdk";
import { IMAGE_UNREADABLE, isOwnStorageUrl, type EvidenceImage } from "./evidence";

// Looks at images respondents saw or uploaded and writes a plain description
// of each, once, so the strategy writer can use what is in the picture and not
// only the caption someone typed under it. Descriptions are stored with the
// draft's evidence, so each image is read a single time.

// A small, fast model is plenty for describing a picture.
const VISION_MODEL = process.env.BRAND_VISION_MODEL?.trim() || "claude-haiku-5-5";
const MAX_BYTES = 4_500_000; // the API takes 5MB per image
const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const PROMPT = `Describe this image for a brand strategist who cannot see it. Say what is actually in it, in plain language, in 60 words or fewer:
- what it shows (subject, setting, any people described only by what they are doing or wearing, never named or identified)
- the visual style: colours, light, composition, typography if any, and whether it feels minimal, busy, polished, raw, warm, cold and so on
- any text visible in the image, copied exactly
Describe only what you can see. Do not guess the intent behind it or say what it means for a brand. No preamble.`;

async function describeOne(client: Anthropic, image: EvidenceImage): Promise<string> {
  if (!isOwnStorageUrl(image.url)) return IMAGE_UNREADABLE;
  const res = await fetch(image.url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) return IMAGE_UNREADABLE;
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!TYPES.has(type)) return IMAGE_UNREADABLE;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return IMAGE_UNREADABLE;

  const response = await client.messages.create({
    model: VISION_MODEL,
    max_tokens: 1000,
    // This model thinks before answering by default, which would use the whole
    // budget on a short description.
    thinking: { type: "disabled" },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: type as "image/jpeg", data: buf.toString("base64") } },
          { type: "text", text: `${PROMPT}\n\nWrite in Australian English with British spelling (socialise, organisation, colour, centre, analyse, program). Keep names and any text visible in the picture as they are.` },
        ],
      },
    ],
  });
  const text = response.content.find((b): b is Anthropic.TextBlock => b.type === "text")?.text.trim();
  return text ? toAU(text) : IMAGE_UNREADABLE;
}

// Describes a batch in parallel. An image that can't be read is marked so it
// isn't tried again on every run.
export async function describeImages(client: Anthropic, images: EvidenceImage[]): Promise<Record<string, string>> {
  const results = await Promise.allSettled(images.map((img) => describeOne(client, img)));
  const notes: Record<string, string> = {};
  results.forEach((r, i) => {
    if (r.status === "fulfilled") notes[images[i].url] = r.value;
    else if (/401|403|rate|overloaded|connection/i.test(String(r.reason))) throw r.reason; // a problem with the key or service, not the image
    else notes[images[i].url] = IMAGE_UNREADABLE;
  });
  return notes;
}
