import { describe, expect, it } from "vitest";
import { auditShot } from "../src/screenshot/analyze";
import { type Block, type Word, rebuildHtml, toBlocks, toSegments } from "../src/screenshot/layout";
import { mergePasses } from "../src/screenshot/ocr";
import { purpleRegions } from "../src/screenshot/pixels";

const word = (text: string, x: number, y: number, h = 20, confidence = 95): Word => ({ text, confidence, box: { x, y, w: text.length * h * 0.5, h } });
const block = (text: string, x: number, y: number, h: number, control = false): Block => ({ text, height: h, lines: 1, control, box: { x, y, w: text.length * h * 0.5, h } });

function image(width: number, height: number, paint: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...paint(x, y), 255], (y * width + x) * 4);
  return { data, width, height };
}

describe("reading a screenshot", () => {
  it("splits a row at wide gaps and drops misread icons", () => {
    const segments = toSegments([[word("FitTrack", 0, 0), word("Features", 400, 0), word("Pricing", 520, 0), word("@", 700, 0)], [word("EJ", 0, 100)]]);
    expect(segments.map((s) => s.text)).toEqual(["FitTrack", "Features", "Pricing"]);
  });
  it("joins wrapped lines into one block", () => {
    const blocks = toBlocks([{ text: "Log workouts and", box: { x: 10, y: 0, w: 200, h: 20 }, height: 20 }, { text: "plan meals", box: { x: 10, y: 30, w: 110, h: 20 }, height: 20 }]);
    expect(blocks.map((b) => b.text)).toEqual(["Log workouts and plan meals"]);
  });
  it("keeps the better reading of the same text", () => {
    const merged = mergePasses([[[word("T", 0, 0, 60, 90), word("ransf", 40, 0, 60, 50)]], [[word("Transform", 0, 0, 60, 96)]]]);
    expect(merged.flat().map((w) => w.text)).toEqual(["Transform"]);
    expect(mergePasses([[[word("Your", 0, 0), word("fithess", 60, 0, 20, 80)]], [[word("fitness", 60, 0, 20, 95)]]]).flat().map((w) => w.text)).toEqual(["Your", "fitness"]);
  });
  it("tells a purple gradient from flat purple and from other colors", () => {
    expect(purpleRegions(image(240, 120, (x) => [90 + x / 3, 60, 230]))[0].gradient).toBe(true);
    expect(purpleRegions(image(240, 120, () => [124, 58, 237]))[0].gradient).toBe(false);
    expect(purpleRegions(image(240, 120, () => [15, 98, 92]))).toEqual([]);
  });
  it("scores a plain image at zero", () => {
    expect(auditShot(image(400, 300, () => [250, 250, 248]), [], [block("Tide times for Whitby harbour", 20, 20, 30)]).score).toBe(0);
  });
  it("rebuilds navigation, headline, actions and columns", () => {
    const html = rebuildHtml([block("FitTrack", 20, 20, 16), block("Pricing", 900, 20, 14), block("Plan your training week", 20, 120, 50), block("Log runs <fast>", 20, 200, 18), block("Start", 20, 260, 16, true), block("Goals", 20, 500, 18), block("Meals", 500, 500, 18), block("Set a weekly target", 20, 530, 14), block("Plan around training", 500, 530, 14)], 1000, 800);
    const doc = new DOMParser().parseFromString(html, "text/html");
    expect(doc.querySelector("h1")!.textContent).toBe("Plan your training week");
    expect(doc.querySelector(".wordmark")!.textContent).toBe("FitTrack");
    expect(doc.querySelector(".hero .actions")!.textContent).toBe("Start");
    expect([...doc.querySelectorAll(".grid li")].map((l) => l.textContent)).toEqual(["GoalsSet a weekly target", "MealsPlan around training"]);
    expect(html).toContain("&lt;fast&gt;");
  });
});
