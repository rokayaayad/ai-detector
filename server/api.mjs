import { SnapshotError } from "./fetch.mjs";
import { snapshot } from "./snapshot.mjs";

const send = (res, status, data) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
};

/** POST /api/snapshot { url }. Returns false for any other path. */
export async function handleApi(req, res) {
  if (new URL(req.url, "http://local").pathname !== "/api/snapshot") return false;
  // JSON only: a cross-site form cannot send it without a preflight, which this server never grants.
  if (req.method !== "POST" || !/^application\/json/.test(req.headers["content-type"] ?? "")) {
    send(res, 405, { error: "Send a POST request with JSON" });
    return true;
  }
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 5000) throw new SnapshotError("That address is too long", 413);
    }
    let url;
    try {
      url = JSON.parse(body).url;
    } catch {
      throw new SnapshotError("The request was not valid JSON", 400);
    }
    if (typeof url !== "string" || !url.trim()) throw new SnapshotError("Enter an address first", 400);
    send(res, 200, await snapshot(url.trim()));
  } catch (error) {
    if (!(error instanceof SnapshotError)) console.error(error);
    send(res, error.status ?? 500, { error: error instanceof SnapshotError ? error.message : "Something went wrong while reading that page" });
  }
  return true;
}
