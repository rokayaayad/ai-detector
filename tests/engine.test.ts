import { describe, expect, it } from "vitest";
import { auditSource } from "../src/engine/audit";
import { gradientKind } from "../src/engine/color";
import { cleanText, findClaim, findEmoji, isGreeting } from "../src/engine/copy";
import { rankWorlds, suggestDirection } from "../src/engine/direction";
import { improveSource } from "../src/engine/improve";
import { exportCode, exportPage } from "../src/engine/preview";
import { PASSES, type Pass } from "../src/engine/signs";
import { parseSource } from "../src/engine/source";
import { parseUtility } from "../src/engine/tailwind";
import landing from "../src/samples/landing.html?raw";
import plain from "../src/samples/plain.html?raw";

const read = (name: string) => (name === "landing" ? landing : plain);
const ALL = new Set<Pass>(PASSES.map((p) => p.id));

function improve(html: string, css = "", passes = ALL) {
  const before = auditSource(parseSource(html, css));
  const source = parseSource(html, css);
  const { direction } = suggestDirection(source);
  const result = improveSource(source, direction, { passes, verdict: before.verdict });
  return { before, source, after: auditSource(source), code: exportCode(source), ...result };
}

const CLEAN = `<!doctype html><html><head><title>Harbour tide tables</title><style>
body { font-family: Georgia, serif; background: #fbfaf7; color: #22201c; margin: 0; }
main { max-width: 720px; padding: 48px 24px; }
h1 { font-size: 36px; font-weight: 500; margin: 0 0 16px; }
table { border-collapse: collapse; } td { padding: 8px 16px; border-bottom: 1px solid #ddd8cc; }
a { color: #0b5c6b; }
</style></head><body><main><h1>Tide times for Whitby harbour</h1><p>High and low water for the next seven days, in local time.</p>
<table><tr><td>Mon</td><td>04:12</td><td>5.1 m</td></tr></table><p><a href="/year">Tables for the whole year</a></p></main></body></html>`;

describe("audit", () => {
  it.each(["landing", "plain"])("scores the %s sample as heavy slop", (name) => {
    const audit = auditSource(parseSource(read(name)));
    expect(audit.verdict).toBe("heavy");
    expect(audit.score).toBeGreaterThan(75);
    const signs = audit.findings.map((f) => f.sign);
    for (const sign of ["purple-gradient", "gradient-text", "emoji-icon", "hype", "off-grid", "centered"]) expect(signs).toContain(sign);
  });

  it("leaves a deliberate page alone", () => {
    const audit = auditSource(parseSource(CLEAN));
    expect(audit.findings).toEqual([]);
    expect(audit.score).toBe(0);
  });

  it("does not count rules the page never uses", () => {
    expect(auditSource(parseSource('<h1 class="a">Tide times</h1>', ".unused{background:linear-gradient(#8b5cf6,#ec4899)}")).score).toBe(0);
  });

  it("does not treat a teal to navy or grey gradient as purple", () => {
    expect(gradientKind("linear-gradient(#eee, #ddd)")).toBe("tone");
    expect(gradientKind("linear-gradient(#0f766e, #115e59)")).toBe("tone");
    expect(gradientKind("linear-gradient(#f97316, #14b8a6)")).toBe("hue");
    expect(gradientKind("linear-gradient(135deg, #667eea 0%, #764ba2 100%)")).toBe("purple");
  });

  it("points each finding at elements on the page", () => {
    const source = parseSource(read("plain"));
    const gradient = auditSource(source).findings.find((f) => f.sign === "purple-gradient")!;
    expect(gradient.hits.flatMap((h) => h.ids).every((id) => source.doc.querySelector(`[data-unslop-id="${id}"]`))).toBe(true);
  });
});

describe("copy", () => {
  const names = new Set(["AI", "InvoiceFlow"]);
  const heading = (t: string) => cleanText(t, { names, role: "heading" });
  it("rewrites hype without adding facts", () => {
    expect(heading("Supercharge Your Invoicing With AI 🚀")).toBe("Speed up your invoicing with AI");
    expect(cleanText("Seamlessly send invoices with our cutting-edge app!", { names, role: "body" })).toBe("Send invoices with our app.");
    expect(heading("Get Started!!")).toBe("Get Started");
    expect(cleanText("Search anything...", { names, role: "label" })).toBe("Search");
  });
  it("keeps plain writing byte for byte", () => {
    for (const t of ["High and low water, in local time.", "  An hour at the U.S. office ", "a user, a European one", "It costs $3.50 (approx.)"]) expect(cleanText(t, { names, role: "body" })).toBe(t);
  });
  it("tells emoji from typographic marks", () => {
    expect(findEmoji("© 2026 Acme™ → 5")).toEqual([]);
    expect(findEmoji("⚙️ 👩‍💻 🇫🇷")).toHaveLength(3);
  });
  it("finds claims and greetings", () => {
    expect(findClaim("Loved by 10,000+ teams")).toBe("Loved by 10,000+ teams");
    expect(findClaim("Used by 3 people in the office")).not.toBeNull();
    expect(findClaim("Invoices for freelancers")).toBeNull();
    expect(isGreeting("Welcome back, Damir! 👋")).toBe(true);
    expect(isGreeting("Hiring plan for October")).toBe(false);
  });
});

describe("improve", () => {
  it.each(["landing", "plain"])("brings the %s sample down to little or no slop", (name) => {
    const { before, after, code, changes } = improve(read(name));
    expect(after.score).toBeLessThan(before.score / 3);
    expect(after.findings.map((f) => f.sign)).not.toContain("purple-gradient");
    expect(code).not.toMatch(/purple-|gradient-text|bg-clip-text|#764ba2|#667eea/);
    expect(findEmoji(code)).toEqual([]);
    expect(new Set(changes.map((c) => c.pass)).size).toBe(8);
    expect(code).not.toContain("data-unslop-id");
  });

  it("keeps links, sections and their order", () => {
    const original = parseSource(read("landing")).doc;
    const { source } = improve(read("landing"));
    const hrefs = (d: Document) => [...d.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs(source.doc)).toEqual(hrefs(original));
    expect(source.doc.querySelectorAll("section").length).toBe(original.querySelectorAll("section").length);
  });

  it("lists removed claims instead of dropping them silently", () => {
    expect(improve(read("landing")).asks.join("\n")).toMatch(/Loved by 10,000\+ freelancers/);
  });

  it("runs only the chosen passes", () => {
    const { changes, code } = improve(read("landing"), "", new Set<Pass>(["copy"]));
    expect(new Set(changes.map((c) => c.pass))).toEqual(new Set(["copy"]));
    expect(code).toContain("from-purple-500");
  });

  it("does not change a clean page", () => {
    const { changes, code } = improve(CLEAN);
    expect(changes).toEqual([]);
    expect(code).toContain("#0b5c6b");
  });

  it("keeps the palette of a page with light slop", () => {
    const { before, code } = improve(CLEAN.replace("local time.", "local time! 🌊").replace("padding: 48px", "padding: 47px"));
    expect(before.verdict).toBe("light");
    expect(code).toContain("background: #fbfaf7");
    expect(code).toContain("padding: 48px 24px");
    expect(code).toContain("in local time.");
  });

  it("rewrites shadcn channel variables in place", () => {
    const { code } = improve('<button class="b">Save</button>', ":root{--primary: 262 83% 58%; --radius: 8px} .b{background:hsl(var(--primary))}");
    expect(code).not.toContain("262 83% 58%");
    expect(code).toMatch(/--primary: \d+ \d+% \d+%/);
  });

  it("returns a fragment for a pasted fragment", () => {
    const { code } = improve('<div class="p-[13px] bg-purple-600 text-white font-black rounded-3xl"><p class="mt-4">Hi there team 🚀</p></div>');
    expect(code).not.toMatch(/<html|<body/);
    expect(code).toContain("p-3");
  });

  it("compiles Tailwind into the standalone page", async () => {
    const source = parseSource('<div class="p-4 bg-teal-700 md:flex rounded-xl"><p class="text-white mt-2">Hello</p></div>');
    const page = await exportPage(source);
    expect(page).toContain(".bg-teal-700");
    expect(page).toMatch(/\.md\\:flex/);
  });
});

describe("input", () => {
  it("builds sample elements for bare CSS", () => {
    const source = parseSource(".card { padding: 13px } .card h3 { color: #8b5cf6 } .btn:hover { transform: scale(1.1) }");
    expect(source.doc.querySelector(".card h3")?.textContent).toBe("Sample heading");
    expect(source.doc.querySelector("button.btn")).not.toBeNull();
    expect(auditSource(source).findings.map((f) => f.sign)).toEqual(expect.arrayContaining(["off-grid", "purple-accent", "hover-lift"]));
  });
  it("reads JSX as markup", () => {
    const source = parseSource('export default function A() { return (<div className="p-4 text-center"><img src="a.png" /><Card className={`mt-2 ${x}`} />Hi</div>); }');
    expect(source.doc.querySelector("div.p-4")).not.toBeNull();
    expect(source.doc.body.textContent).not.toContain("export default");
  });
  it("survives broken CSS", () => {
    expect(parseSource("<style>.a{color:red</style><p>x</p>").notes.length + 1).toBeGreaterThan(0);
  });
  it("splits variants outside brackets only", () => {
    expect(parseUtility("md:hover:bg-[url(a:b)]")).toMatchObject({ variants: ["md", "hover"], base: "bg-[url(a:b)]" });
  });
  it("takes the direction from the page's subject", () => {
    expect(rankWorlds("Send invoices and track payments for your team")[0].id).toBe("ledger");
    expect(rankWorlds("Plan meals and build habits")[0].id).toBe("garden");
    expect(rankWorlds("")[0].id).toBe("depot");
  });
});

describe("regressions", () => {
  it("leaves names in links and labels alone", () => {
    const names = new Set<string>();
    for (const t of ["NVIDIA", "Hudson River Trading", "Python Software Foundation"]) expect(cleanText(t, { names, role: "label" })).toBe(t);
    expect(cleanText("Talk To Sales", { names, role: "label" })).toBe("Talk to sales");
    expect(cleanText("PAID THIS MONTH", { names, role: "body" })).toBe("Paid this month");
  });
  it("removes a blurred blob whole, never just its blur", () => {
    const { code } = improve('<div class="glow"><svg><circle r="9"/></svg></div><p class="soft">Tide times!</p>', ".glow{filter:blur(120px)} .soft{filter:blur(30px)}");
    expect(code).not.toContain("<circle");
    expect(code).toContain("blur(30px)");
    const compiled = improve('<div class="glow"></div><p>Tide times!</p>', ".glow:after{content:'';background-color:#99cc7d;--tw-blur:blur(120px);filter:var(--tw-blur,) var(--tw-drop-shadow,)}");
    expect(compiled.code).not.toContain("#99cc7d");
  });
  it("warns about right to left only when the page is mostly that", () => {
    const rtl = (html: string) => improve(html).asks.some((a) => /right to left/.test(a));
    expect(rtl("<h1>لوحة التحكم</h1><p>الطلبات اليوم</p>")).toBe(true);
    expect(rtl("<h1>Find Python packages</h1><p>Install software shared by the community</p><a>עברית</a>")).toBe(false);
  });
  it("joins a headline split for its gradient before rewording it", () => {
    const { source } = improve('<section><h1>Supercharge Your Invoicing With <span class="g">AI-Powered Magic</span></h1><p>Send invoices. Unleash growth!</p></section>', ".g{background:linear-gradient(90deg,#8b5cf6,#ec4899);-webkit-background-clip:text;color:transparent}");
    expect(source.doc.querySelector("h1")!.innerHTML).toBe("Speed up your invoicing with AI");
    expect(source.doc.querySelector("p")!.textContent).toBe("Send invoices. Use growth.");
  });
  it("does not turn an inline text gradient into a solid block", () => {
    const { code } = improve('<b class="g" style="background-image: linear-gradient(135deg, #e9d5ff, #818cf8)">$48,210</b>', ".g{background:linear-gradient(#f0abfc,#818cf8);background-clip:text;color:transparent}");
    expect(code).not.toMatch(/background/);
  });
  it("removes washes written as arbitrary utilities", () => {
    const html = '<div class="p-4 mt-2 flex bg-[radial-gradient(40%_45%_at_50%_18%,rgba(168,85,247,0.55),transparent_70%)]"></div><p class="text-sm mt-4">Tide times</p>';
    const { before, code } = improve(html);
    expect(before.findings.map((f) => f.sign)).toContain("blob");
    expect(code).not.toContain("gradient");
  });
});
