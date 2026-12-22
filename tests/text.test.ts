import JSZip from "jszip";
import mammoth from "mammoth";
import { describe, expect, it } from "vitest";
import { ARABIC_SAMPLE, ENGLISH_SAMPLE } from "../src/samples/text";
import { auditText } from "../src/text/audit";
import { fromHtml, readDocx, toPlainText, writeDocx } from "../src/text/docx";
import { diffWords, improveText } from "../src/text/improve";
import { parseText, sentencesOf } from "../src/text/model";

const audit = (t: string) => auditText(parseText(t));
const signs = (t: string) => audit(t).findings.map((f) => f.sign);
const fix = (t: string) => improveText(parseText(t)).blocks.map((b) => b.text).join("\n");

const DARWIN = "When on board H.M.S. Beagle, as naturalist, I was much struck with certain facts in the distribution of the inhabitants of South America, and in the geological relations of the present to the past inhabitants of that continent. These facts seemed to me to throw some light on the origin of species—that mystery of mysteries, as it has been called by one of our greatest philosophers. On my return home, it occurred to me, in 1837, that something might perhaps be made out on this question by patiently accumulating and reflecting on all sorts of facts which could possibly have any bearing on it. After five years' work I allowed myself to speculate on the subject, and drew up some short notes; these I enlarged in 1844 into a sketch of the conclusions, which then seemed to me probable: from that period to the present day I have steadily pursued the same object.";
const LINCOLN = "Four score and seven years ago our fathers brought forth on this continent, a new nation, conceived in Liberty, and dedicated to the proposition that all men are created equal. Now we are engaged in a great civil war, testing whether that nation, or any nation so conceived and so dedicated, can long endure. We are met on a great battle-field of that war. We have come to dedicate a portion of that field, as a final resting place for those who here gave their lives that that nation might live. It is altogether fitting and proper that we should do this.";
const NOTE = "The boiler went out again on Tuesday. I rang Pete, who said the thermocouple was probably gone and that he could come Thursday if the van was back. It wasn't. So we had two cold nights, and Maya slept in her coat. He fitted the part on Friday for £85. If it fails again before March I'd rather replace the whole unit than keep paying call-out fees.";
const KHALDUN = "اعلم أن فن التاريخ فن عزيز المذهب جم الفوائد شريف الغاية، إذ هو يوقفنا على أحوال الماضين من الأمم في أخلاقهم، والأنبياء في سيرهم، والملوك في دولهم وسياستهم. فهو محتاج إلى مآخذ متعددة ومعارف متنوعة، وحسن نظر وتثبت يفضيان بصاحبهما إلى الحق.";
const AR_NOTE = "تعطلت السيارة صباح الأحد قرب الجسر. اتصلت بأخي فجاء بعد ساعة ومعه بطارية قديمة، لكنها لم تنفع. تركناها هناك وعدنا مشيًا. قال الميكانيكي إن المشكلة في المولد وإن إصلاحه يكلف ثلاثمئة ريال، وطلب أن أعود يوم الأربعاء.";

describe("AI score", () => {
  it.each([["English", ENGLISH_SAMPLE], ["Arabic", ARABIC_SAMPLE]])("rates the %s sample as strong", (_n, text) => {
    const { score, verdict } = audit(text);
    expect(score).toBeGreaterThan(65);
    expect(verdict).toBe("heavy");
  });
  it.each([["Darwin", DARWIN], ["Lincoln", LINCOLN], ["a personal note", NOTE], ["Ibn Khaldun", KHALDUN], ["an Arabic note", AR_NOTE]])("rates %s as human", (_n, text) => {
    expect(audit(text).findings).toEqual([]);
    expect(audit(text).score).toBe(0);
  });
  it("does not condemn a short text for one phrase", () => {
    expect(audit("Moreover, the shop is closed on Friday.").score).toBeLessThan(45);
  });
  it("scores the same habits the same in a longer text", () => {
    const body = ENGLISH_SAMPLE.replace(/^#.*\n/, "");
    expect(Math.abs(audit(body).score - audit(`${body}\n\n${body.replace(/\w+ing/g, "running")}`).score)).toBeLessThan(15);
  });
  it("handles nothing at all", () => {
    expect(auditText([]).score).toBe(0);
  });
});

describe("text rewriting", () => {
  it.each([
    ["Moreover, it is important to note that costs fell.", "Costs fell."],
    ["We utilize a wide range of tools in order to work.", "We use many tools to work."],
    ["This is an invaluable tool.", "This is a useful tool."],
    ["Exercise plays a crucial role in recovery.", "Exercise is important for recovery."],
    ["The app not only saves time but also reduces waste.", "The app saves time and reduces waste."],
    ["The bridge stands as a testament to their skill.", "The bridge shows their skill."],
    ["In today's fast-paced world, people cook less.", "People cook less."],
    ["She has an MBA and we facilitate training.", "She has an MBA and we help training."],
    ["Certainly! Here is an essay on birds.\nBirds sing. I hope this helps!", "\nBirds sing."],
    ["كما تلعب المدرسة دوراً هاماً في بناء الشخصية.", "كما تؤثر المدرسة في بناء الشخصية."],
    ["ومن الجدير بالذكر أن المهندسين وصلوا.", "إن المهندسين وصلوا."],
    ["علاوةً على ذلك، انخفض السعر بشكلٍ كبير.", "انخفض السعر كثيرًا."],
    ["Tea can play a key role in recovery.", "Tea can be important for recovery."],
    ["Consequently, the shop closed.", "So the shop closed."],
    ["Certainly! Birds sing.", "Birds sing."],
    ["نتيجةً لذلك، أغلق المتجر.", "لذلك، أغلق المتجر."],
    ["في الختام، نشكر الحضور.", "نشكر الحضور."],
  ])("%s", (from, to) => expect(fix(from)).toBe(to));

  it.each(["Significantly more people came.", "Overall performance improved.", "Let me know if you need the keys.", "Our endeavors to win failed.", "It does not play a key role in this.", "This is the state-of-the-art in vision.", "He has financial leverage over them.", "They run a foster home.", "Not only does it rain, but it also snows.", "Pages 10–12 cover 1990–2000.", "Dr. Smith met J. R. Hale at 5.30 p.m. in Leeds.", DARWIN, LINCOLN, NOTE, KHALDUN, AR_NOTE])("leaves this alone: %s", (text) => expect(fix(text)).toBe(text));

  it("lowers the score of both samples and does not touch headings", () => {
    for (const sample of [ENGLISH_SAMPLE, ARABIC_SAMPLE]) {
      const blocks = parseText(sample);
      const result = improveText(blocks);
      expect(result.audit.score).toBeLessThan(audit(sample).score / 2);
      expect(result.blocks).toHaveLength(blocks.length);
      expect(result.blocks[0]).toEqual(blocks[0]);
    }
  });
  it("is stable when run on its own output", () => {
    for (const sample of [ENGLISH_SAMPLE, ARABIC_SAMPLE]) expect(fix(fix(sample))).toBe(fix(sample));
  });
  it("asks for the source instead of inventing one", () => {
    expect(improveText(parseText("Studies show that tea helps sleep.")).asks.join()).toContain("Studies show");
  });
  it("treats English inside an Arabic document by its own rules", () => {
    expect(fix("نستخدم نظام Excel يوميا.\nMoreover, we utilize it.")).toBe("نستخدم نظام Excel يوميا.\nWe use it.");
  });
  it("breaks up an even rhythm", () => {
    const even = "The tool saves time each week. It reduces errors in every report. It keeps the team well informed. It sends a summary each Friday.";
    expect(signs(even)).toContain("uniform");
    expect(fix(even)).toContain("each week, and it reduces");
  });
});

describe("structure", () => {
  it("splits sentences around abbreviations and Arabic marks", () => {
    expect(sentencesOf(parseText("Dr. Lee paid $3.50. Why? Nobody knows...")).map((s) => s.text)).toEqual(["Dr. Lee paid $3.50.", "Why?", "Nobody knows..."]);
    expect(sentencesOf(parseText("هل وصلت؟ نعم. شكرًا!"))).toHaveLength(3);
  });
  it("points at exact positions", () => {
    const blocks = parseText("  One here.  Two here. ");
    for (const s of sentencesOf(blocks)) expect(blocks[s.block].text.slice(s.start, s.end)).toBe(s.text);
  });
  it("reads pasted Markdown as structure", () => {
    expect(parseText("## Title\n- **Bold** item\n2. Second\n\n---\nBody")).toEqual([{ kind: "h2", text: "Title" }, { kind: "bullet", text: "Bold item" }, { kind: "number", text: "Second" }, { kind: "p", text: "Body" }]);
  });
  it("rebuilds both versions from the diff", () => {
    const [a, b] = ["We utilize many tools now.", "We use many good tools."];
    const parts = diffWords(a, b);
    expect(parts.filter((p) => p.kind !== "new").map((p) => p.text).join("")).toBe(a);
    expect(parts.filter((p) => p.kind !== "gone").map((p) => p.text).join("")).toBe(b);
  });
  it("copies as readable plain text", () => {
    expect(toPlainText([{ kind: "h1", text: "T" }, { kind: "number", text: "a" }, { kind: "number", text: "b" }, { kind: "p", text: "" }, { kind: "p", text: "End" }])).toBe("T\n\n1. a\n2. b\n\nEnd");
  });
});

describe("Word files", () => {
  const blocks = parseText("# عنوان\nفقرة عربية هنا.\n- Item\n1. First\n2. Second\nPlain & <safe> text.");
  it("writes a file that reads back the same, with Arabic set right to left", async () => {
    const buffer = Buffer.from(await (await writeDocx(blocks)).arrayBuffer());
    expect(fromHtml((await mammoth.convertToHtml({ buffer })).value).blocks).toEqual(blocks);
    const xml = await (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string");
    expect(xml.match(/<w:bidi\/>/g)).toHaveLength(2);
    expect(xml.match(/<w:rtl\/>/g)).toHaveLength(2);
  });
  it("keeps nested lists and table text, once each", () => {
    const { blocks: read, tables } = fromHtml("<ul><li>A<ul><li>B</li></ul></li></ul><table><tr><td><p>C</p></td></tr></table>");
    expect(read.map((b) => b.text)).toEqual(["A", "B", "C"]);
    expect(tables).toBe(true);
  });
  it("explains files it cannot read", async () => {
    await expect(readDocx(new File(["x"], "old.doc"))).rejects.toThrow(/older/);
    await expect(readDocx(new File(["not a zip"], "bad.docx"))).rejects.toThrow(/could not be read/);
  });
});
