import { type Server, createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { type Page, expect, test } from "@playwright/test";

const SAMPLE = fileURLToPath(new URL("../../src/samples/plain.html", import.meta.url));
const score = async (page: Page) => Number.parseInt((await page.getByTestId("score").textContent({ timeout: 45_000 }))!);
const generate = async (page: Page) => {
  await page.getByRole("button", { name: "Generate improved version" }).click();
  await expect(page.getByRole("heading", { name: "Before and after" })).toBeVisible({ timeout: 20_000 });
};
const pickCode = (page: Page) => page.getByText("Code", { exact: true }).click();

let site: Server;
let origin = "";
test.beforeAll(async () => {
  site = createServer((req, res) => {
    if (req.url === "/app.js") return void res.setHeader("content-type", "text/javascript").end(`document.getElementById("root").innerHTML = '<section class="hero"><h1>Unlock Your Potential 🚀</h1><p>Rendered by script, with enough words to audit.</p></section>'; const s = document.createElement("style"); document.head.append(s); s.sheet.insertRule(".hero{background:linear-gradient(135deg,#667eea,#764ba2);padding:33px}");`);
    res.setHeader("content-type", "text/html").end('<!doctype html><title>Shell</title><div id="root"></div><script src="/app.js"></script>');
  });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  origin = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
});
test.afterAll(() => void site.close());

test("sample page: audit, improve, compare, copy and download", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Tailwind landing page" }).click();
  expect(await score(page)).toBeGreaterThan(80);
  await page.getByRole("button", { name: /^Purple gradient/ }).click();
  await expect(page.getByText("Fix: one flat surface")).toBeVisible();
  await generate(page);
  await expect(page.getByRole("img", { name: /After (\d|1\d)%$/ })).toBeVisible();

  const after = page.frameLocator('iframe[title="After"]');
  await expect(after.locator("h1")).toHaveText("Speed up your invoicing with AI");
  // Left edges of the hero and the next section line up.
  const edge = (selector: string) => after.locator(selector).first().evaluate((el) => el.getBoundingClientRect().left);
  expect(Math.abs((await edge("h1")) - (await edge("h2")))).toBeLessThan(2);

  await page.getByText("Slider", { exact: true }).click();
  await page.getByRole("slider").fill("20");
  await page.getByText("Phone", { exact: true }).click();
  await expect(page.locator('iframe[title="After"]')).toHaveCSS("width", "390px");

  await page.getByRole("button", { name: "Copy code" }).click();
  await expect(page.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Speed up your invoicing with AI");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download page" }).click()]);
  expect(file.suggestedFilename()).toBe("improved.html");
  expect(errors).toEqual([]);
});

test("improved text meets contrast on its real background", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "plain CSS one" }).click();
  await score(page);
  await generate(page);
  const pair = await page.frameLocator('iframe[title="After"]').locator(".hero h1").evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el.closest(".hero")!).backgroundColor]);
  const light = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number).reduce((a, b) => a + b);
  expect(Math.abs(light(pair[0]) - light(pair[1]))).toBeGreaterThan(400);
});

test("pasted code never runs", async ({ page }) => {
  await page.goto("/");
  await pickCode(page);
  await page.getByLabel("HTML").fill('<h1>Tide times</h1><img src=x onerror="parent.hacked=1"><script>parent.hacked=1</script><a href="javascript:parent.hacked=1">Go</a>');
  await page.getByRole("button", { name: "Analyze" }).click();
  expect(await score(page)).toBe(0);
  await expect(page.getByText("No real slop")).toBeVisible();
  await generate(page);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
});

test("an address that renders with JavaScript is opened in a browser", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Website address").fill(origin);
  await page.getByRole("button", { name: "Analyze" }).click();
  expect(await score(page)).toBeGreaterThan(30);
  await expect(page.getByText("opened in a browser first")).toBeVisible();
  await expect(page.frameLocator('iframe[title="Audited page"]').locator("h1")).toHaveText(/Unlock Your Potential/);
});

test("a bad address explains itself", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Website address").fill("ftp://example.com");
  await page.getByRole("button", { name: "Analyze" }).click();
  await expect(page.getByRole("alert")).toHaveText(/Only http and https/);
});

test("screenshot: read, scored and rebuilt", async ({ page, context }) => {
  test.setTimeout(60_000);
  const shot = await context.newPage();
  await shot.setViewportSize({ width: 1280, height: 900 });
  await shot.goto(`file://${SAMPLE}`);
  const buffer = await shot.screenshot({ fullPage: true });
  await page.goto("/");
  await page.getByText("Screenshot", { exact: true }).click();
  await page.locator("input[type=file]").setInputFiles({ name: "page.png", mimeType: "image/png", buffer });
  await page.getByRole("button", { name: "Analyze" }).click();
  expect(await score(page)).toBeGreaterThan(40);
  await expect(page.getByRole("button", { name: /^Purple gradient/ })).toBeVisible();
  await generate(page);
  const after = page.frameLocator('iframe[title="After"]');
  await expect(after.locator("h1")).toHaveText(/fitness journey today/i);
  await expect(after.locator(".actions a")).toHaveCount(2);
  await expect(after.locator(".grid li")).toHaveCount(3);
});

test("phone layout has no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "plain CSS one" }).click();
  await score(page);
  await generate(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(page.getByRole("heading", { name: "Improved code" })).toBeAttached();
});
