import type { Block, Kind } from "./model";
import { langOf } from "./model";

const MAX_BYTES = 20_000_000;

/** Reads a Word file in the browser. Text and structure are kept, images and character styling are not. */
export async function readDocx(file: File): Promise<{ blocks: Block[]; notes: string[] }> {
  if (/\.doc$/i.test(file.name)) throw new Error("That is an older .doc file. Open it in Word, save it as .docx, then try again.");
  if (file.size > MAX_BYTES) throw new Error("That file is over 20 MB. Remove its images, or paste the text instead.");
  const { default: mammoth } = await import("mammoth");
  let html: string;
  try {
    const arrayBuffer = await file.arrayBuffer();
    html = (await mammoth.convertToHtml({ arrayBuffer }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) })).value;
  } catch {
    throw new Error("That file could not be read as a Word document. Check that it is a .docx and is not password protected.");
  }
  const { blocks, tables, images } = fromHtml(html);
  if (!blocks.length) throw new Error("No text was found in that document. If it is a scan, the words are part of an image.");
  const lost = [images && "images", tables && "table layout"].filter(Boolean).join(" and ");
  return { blocks, notes: [`Text, headings and lists are kept in the new Word file. Bold, colors and other styling are not${lost ? `, and neither are this document's ${lost}` : ""}.`] };
}

export function fromHtml(html: string): { blocks: Block[]; tables: boolean; images: boolean } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks: Block[] = [];
  const add = (kind: Kind, node: Element) => {
    const copy = node.cloneNode(true) as Element;
    for (const nested of copy.querySelectorAll("ul, ol, sup")) nested.remove();
    for (const br of copy.querySelectorAll("br")) br.replaceWith(" ");
    const text = (copy.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) blocks.push({ kind, text });
  };
  for (const el of doc.body.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li")) {
    if (el.tagName === "P" && el.parentElement?.tagName === "LI") continue;
    if (el.tagName === "LI") add(el.parentElement?.tagName === "OL" ? "number" : "bullet", el);
    else if (el.tagName === "P") add("p", el);
    else add(`h${Math.min(3, Number(el.tagName[1]))}` as Kind, el);
  }
  return { blocks, tables: !!doc.querySelector("table"), images: !!doc.querySelector("img") };
}

export async function writeDocx(blocks: Block[]): Promise<Blob> {
  const { AlignmentType, Document, HeadingLevel, LevelFormat, Packer, Paragraph, TextRun } = await import("docx");
  const headings = { h1: HeadingLevel.HEADING_1, h2: HeadingLevel.HEADING_2, h3: HeadingLevel.HEADING_3 };
  let list = 0;
  const children = blocks.map(({ kind, text }, i) => {
    if (kind === "number" && blocks[i - 1]?.kind !== "number") list++;
    const rtl = langOf(text) === "ar";
    return new Paragraph({
      ...(kind in headings ? { heading: headings[kind as keyof typeof headings] } : {}),
      ...(kind === "bullet" ? { bullet: { level: 0 } } : {}),
      ...(kind === "number" ? { numbering: { reference: "numbers", level: 0, instance: list } } : {}),
      bidirectional: rtl,
      spacing: { after: kind === "p" ? 160 : 80 },
      children: [new TextRun({ text, rightToLeft: rtl, ...(rtl ? { language: { bidirectional: "ar-SA" } } : {}) })],
    });
  });
  const font = { ascii: "Calibri", hAnsi: "Calibri", cs: "Arial" };
  return Packer.toBlob(new Document({
    styles: { default: { document: { run: { font, size: 22 } } } },
    numbering: { config: [{ reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.START, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] }] },
    sections: [{ children }],
  }));
}

/** Plain text with the same structure, for the clipboard. */
export function toPlainText(blocks: Block[]): string {
  let n = 0;
  return blocks.filter((b) => b.text).map((b, i, all) => {
    n = b.kind === "number" ? n + 1 : 0;
    const line = b.kind === "bullet" ? `• ${b.text}` : b.kind === "number" ? `${n}. ${b.text}` : b.text;
    const inList = /bullet|number/.test(b.kind) && all[i + 1]?.kind === b.kind;
    return line + (i === all.length - 1 ? "" : inList ? "\n" : "\n\n");
  }).join("");
}
