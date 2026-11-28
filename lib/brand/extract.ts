import "server-only";

// Pulls plain text out of an uploaded source so it can be previewed and, later,
// read alongside the discovery answers. The original file is kept as well, so
// a PDF audit can still be handed to Claude whole (swatches, screenshots and
// all) rather than only as the text we managed to extract here.

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const ACCEPTED_EXTENSIONS = [".txt", ".md", ".vtt", ".srt", ".docx", ".pdf"];

export interface Extracted {
  text: string;
  wordCount: number;
}

function extension(fileName: string): string {
  const i = fileName.lastIndexOf(".");
  return i >= 0 ? fileName.slice(i).toLowerCase() : "";
}

export function isAcceptedFile(fileName: string): boolean {
  return ACCEPTED_EXTENSIONS.includes(extension(fileName));
}

// Subtitle files interleave cue numbers and timings with the words; the
// timings are noise for reading a conversation, so drop them and keep the
// speech (and any speaker labels) in order.
function stripSubtitleTimings(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/gm, "")
    .split(/\r?\n/)
    .filter((line) => {
      const l = line.trim();
      if (!l) return false;
      if (/^\d+$/.test(l)) return false;
      if (/^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s*-->/.test(l)) return false;
      if (/^(NOTE|STYLE)\b/.test(l)) return false;
      return true;
    })
    .join("\n");
}

export async function extractText(fileName: string, data: Uint8Array): Promise<Extracted> {
  const ext = extension(fileName);
  let text = "";

  if (ext === ".txt" || ext === ".md") {
    text = new TextDecoder("utf-8").decode(data);
  } else if (ext === ".vtt" || ext === ".srt") {
    text = stripSubtitleTimings(new TextDecoder("utf-8").decode(data));
  } else if (ext === ".docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer: Buffer.from(data) });
    text = result.value;
  } else if (ext === ".pdf") {
    const { extractText: pdfText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const result = await pdfText(pdf, { mergePages: true });
    text = Array.isArray(result.text) ? result.text.join("\n\n") : result.text;
  } else {
    throw new Error(`Can't read ${ext || "this"} files yet. Use ${ACCEPTED_EXTENSIONS.join(", ")}.`);
  }

  text = text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const wordCount = text ? text.split(/\s+/).length : 0;
  return { text, wordCount };
}
