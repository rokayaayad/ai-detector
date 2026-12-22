// @vitest-environment node
import { type Server, createServer } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module
import { checkUrl, isPublicAddress, safeFetch } from "../server/fetch.mjs";
// @ts-expect-error plain JavaScript module
import { isShell, snapshot } from "../server/snapshot.mjs";

let server: Server;
let base: string;
beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/style.css") return void res.setHeader("content-type", "text/css").end("body{background:url(bg.png)} h1{color:#8b5cf6}");
    if (req.url === "/to-meta") return void res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data" }).end();
    if (req.url === "/file.pdf") return void res.setHeader("content-type", "application/pdf").end("x");
    if (req.url === "/missing") return void res.writeHead(404).end();
    res.setHeader("content-type", "text/html").end('<html><head><link rel="stylesheet" href="/style.css"><link rel=stylesheet href=/gone></head><body><h1>Tide times</h1></body></html>'.replace("/gone", "/missing"));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => void server.close());

const withPrivate = async <T>(fn: () => Promise<T>) => {
  process.env.ALLOW_PRIVATE_HOSTS = "1";
  try {
    return await fn();
  } finally {
    delete process.env.ALLOW_PRIVATE_HOSTS;
  }
};

describe("private network guard", () => {
  it.each(["http://127.0.0.1/", "http://localhost/", "http://2130706433/", "http://0x7f.1/", "http://[::1]/", "http://[::ffff:10.0.0.1]/", "http://169.254.169.254/", "http://10.1.2.3/", "http://intranet/", "http://db.internal/", "http://example.com:8080/", "ftp://example.com/", "file:///etc/passwd", "http://a:b@example.com/", "nonsense"])("refuses %s", (url) => {
    expect(() => checkUrl(url)).toThrow();
  });
  it("allows public addresses", () => {
    expect(checkUrl("https://example.com/a").hostname).toBe("example.com");
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("64:ff9b::a00:1")).toBe(false);
  });
  it("refuses a local fetch even with a direct call", async () => {
    await expect(safeFetch(base)).rejects.toThrow(/ports|private/);
  });
});

describe("snapshot", () => {
  it("inlines stylesheets and reports the ones it missed", async () => {
    const page = await withPrivate<{ html: string; notes: string[] }>(() => snapshot(base));
    expect(page.html).toContain("h1{color:#8b5cf6}");
    expect(page.html).toContain(`url("${base}/bg.png")`);
    expect(page.html).toContain("<base href=");
    expect(page.notes.join()).toMatch(/1 stylesheet could not be read/);
  });
  it("explains pages it cannot use", async () => {
    await withPrivate(async () => {
      await expect(snapshot(`${base}/missing`)).rejects.toThrow(/404/);
      await expect(snapshot(`${base}/file.pdf`)).rejects.toThrow(/not a web page/);
    });
  });
  it("recognises client-rendered shells", () => {
    expect(isShell('<div id="root"></div><script src="/a.js"></script>')).toBe(true);
    expect(isShell(`<p>${"text ".repeat(80)}</p><script></script>`)).toBe(false);
  });
});
