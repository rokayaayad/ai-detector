import { chromium } from "playwright-core";
import { safeFetch } from "./fetch.mjs";
import { chromiumPath } from "./snapshot.mjs";

let running = 0;

/** Opens a client-rendered page and returns its HTML, or null when no browser is available. */
export async function renderPage(url) {
  const executablePath = chromiumPath();
  if (!executablePath || running >= 2) return null;
  running++;
  let browser;
  try {
    // Every request goes through safeFetch below. The dead proxy stops anything that slips past.
    browser = await chromium.launch({ executablePath, headless: true, proxy: { server: "http://127.0.0.1:9", bypass: "<-loopback>" } });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: false });
    await context.routeWebSocket(/.*/, (ws) => ws.close());
    let requests = 0;
    await context.route("**/*", async (route) => {
      const request = route.request();
      if (++requests > 150 || request.method() !== "GET" || /^(image|media|font)$/.test(request.resourceType())) return route.abort();
      try {
        const res = await safeFetch(request.url());
        await route.fulfill({ status: res.status, contentType: res.type, body: res.body, headers: { "access-control-allow-origin": "*" } });
      } catch {
        await route.abort().catch(() => {});
      }
    });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
    await page.waitForLoadState("networkidle", { timeout: 6_000 }).catch(() => {});
    return await page.evaluate(() => {
      // CSS-in-JS writes rules straight to the sheet, leaving the tag empty.
      for (const el of document.querySelectorAll("style")) if (!el.textContent.trim() && el.sheet) el.textContent = [...el.sheet.cssRules].map((r) => r.cssText).join("\n");
      return `<!doctype html>${document.documentElement.outerHTML}`;
    });
  } catch {
    return null;
  } finally {
    running--;
    await browser?.close().catch(() => {});
  }
}
