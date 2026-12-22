import { type Page, expect, test } from "@playwright/test";
import { Document, Packer, Paragraph, TextRun } from "docx";
import mammoth from "mammoth";

const open = async (page: Page) => {
  // The tab must work on static hosting, so any call to a server fails the test.
  await page.route("**/api/**", (route) => { throw new Error(`Called the server: ${route.request().url()}`); });
  await page.goto("/");
  await page.getByText("Word / Text", { exact: true }).click();
};
const score = async (page: Page) => Number.parseInt((await page.getByTestId("score").textContent())!);
const download = async (page: Page) => {
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .docx" }).click()]);
  return { name: file.suggestedFilename(), html: (await mammoth.convertToHtml({ path: await file.path() })).value };
};
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test("pasted English: score, highlights, rewrite, copy and Word download", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await page.getByLabel(/Or paste text/).fill("Moreover, we utilize many tools. The shop opened in 1987 on Mill Road. It is important to note that rent went up. Furthermore, staff play a crucial role in sales.");
  await page.getByRole("button", { name: "Analyze" }).click();
  expect(await score(page)).toBeGreaterThan(45);
  await expect(page.locator("mark")).toHaveCount(3);
  await page.getByRole("button", { name: /^Clichés/ }).click();
  await expect(page.locator("mark")).toHaveCount(1);

  const before = await score(page);
  await page.getByRole("button", { name: "Generate improved version" }).click();
  const after = page.getByRole("group", { name: "After" });
  await expect(after).toHaveText("We use many tools. The shop opened in 1987 on Mill Road. Rent went up. Staff are important for sales.");
  expect(Number((await page.getByRole("img", { name: /After/ }).getAttribute("aria-label"))!.match(/After (\d+)/)![1])).toBeLessThan(before);
  await page.getByRole("button", { name: "Copy text" }).click();
  await expect(page.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("We use many tools.");
  const file = await download(page);
  expect(file.name).toBe("improved-text.docx");
  expect(file.html).toContain("Rent went up.");
  expect(errors).toEqual([]);
});

test("Arabic Word file: read, shown right to left and saved again", async ({ page }) => {
  const text = "علاوة على ذلك، تلعب المدرسة دورًا هامًا في بناء الشخصية.";
  const buffer = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ bidirectional: true, children: [new TextRun({ text, rightToLeft: true })] })] }] }));
  await open(page);
  await page.getByLabel("Word document").setInputFiles({ name: "تقرير.docx", mimeType: DOCX, buffer });
  await page.getByRole("button", { name: "Analyze" }).click();
  await expect(page.locator("mark")).toHaveCSS("direction", "rtl");
  await page.getByRole("button", { name: "Generate improved version" }).click();
  await expect(page.getByRole("group", { name: "After" })).toHaveText("تؤثر المدرسة في بناء الشخصية.");
  const file = await download(page);
  expect(file.name).toBe("تقرير-improved.docx");
  expect(file.html).toBe("<p>تؤثر المدرسة في بناء الشخصية.</p>");
});

test("a broken Word file explains itself", async ({ page }) => {
  await open(page);
  await page.getByLabel("Word document").setInputFiles({ name: "x.docx", mimeType: DOCX, buffer: Buffer.from("nope") });
  await page.getByRole("button", { name: "Analyze" }).click();
  await expect(page.getByRole("alert")).toHaveText(/could not be read as a Word document/);
  await page.getByRole("button", { name: /Remove the file/ }).click();
  await expect(page.getByLabel(/Or paste text/)).toBeVisible();
});

test("text tab fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "Arabic one" }).click();
  await page.getByRole("button", { name: "Generate improved version" }).click();
  await expect(page.getByRole("heading", { name: "Left for you" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
