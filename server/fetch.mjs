// Fetching pages on behalf of a visitor, without letting them reach this server's own network.
import { lookup as dnsLookup } from "node:dns";
import ipaddr from "ipaddr.js";
import { Agent, ProxyAgent, fetch } from "undici";

const MAX_BYTES = 6_000_000;
const TIMEOUT = 12_000;
const UA = "Mozilla/5.0 (compatible; SlopDetector/1.0)";
// For local development and tests only.
const allowPrivate = () => process.env.ALLOW_PRIVATE_HOSTS === "1";

export class SnapshotError extends Error {
  constructor(message, status = 422) {
    super(message);
    this.status = status;
  }
}

export function isPublicAddress(address) {
  if (!ipaddr.isValid(address)) return false;
  return ipaddr.process(address).range() === "unicast";
}

// The check runs on the address the socket connects to, so DNS cannot change its answer in between.
function guardedLookup(hostname, options, done) {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error);
    if (!allowPrivate() && !addresses.every((a) => isPublicAddress(a.address))) return done(Object.assign(new Error("private address"), { code: "EPRIVATE" }));
    if (options.all) return done(null, addresses);
    done(null, addresses[0].address, addresses[0].family);
  });
}

const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const direct = new Agent({ connect: { lookup: guardedLookup, timeout: TIMEOUT } });
// Behind a proxy the proxy resolves names, so names are also checked here first.
const proxied = proxy ? new ProxyAgent(proxy) : null;

export function checkUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new SnapshotError("That is not a valid address. Try something like https://example.com", 400);
  }
  if (!/^https?:$/.test(url.protocol)) throw new SnapshotError("Only http and https addresses can be read", 400);
  if (url.username || url.password) throw new SnapshotError("Addresses with a username or password are not supported", 400);
  if (allowPrivate()) return url;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (url.port) throw new SnapshotError("Only the standard web ports can be read", 400);
  if (ipaddr.isValid(host) ? !isPublicAddress(host) : !host.includes(".") || /\.(local|internal|localhost|home|lan)\.?$/i.test(host)) throw new SnapshotError("That address is on a private network, so it cannot be read", 400);
  return url;
}

async function resolvesPublic(hostname) {
  if (allowPrivate() || ipaddr.isValid(hostname.replace(/^\[|\]$/g, ""))) return;
  await new Promise((resolve, reject) =>
    guardedLookup(hostname, { all: true }, (error) => {
      if (error?.code === "EPRIVATE") reject(new SnapshotError("That address is on a private network, so it cannot be read", 400));
      else resolve(); // The proxy may know names this machine cannot resolve.
    }),
  );
}

export async function safeFetch(input, { accept = "*/*", maxBytes = MAX_BYTES } = {}) {
  let url = checkUrl(input);
  const signal = AbortSignal.timeout(TIMEOUT);
  for (let hop = 0; hop < 6; hop++) {
    const useProxy = proxied && !allowPrivate();
    if (useProxy) await resolvesPublic(url.hostname);
    let response;
    try {
      response = await fetch(url, { redirect: "manual", signal, dispatcher: useProxy ? proxied : direct, headers: { "user-agent": UA, accept } });
    } catch (error) {
      if (error?.cause?.code === "EPRIVATE") throw new SnapshotError("That address is on a private network, so it cannot be read", 400);
      if (error?.name === "TimeoutError") throw new SnapshotError(`${url.hostname} took too long to answer`, 504);
      throw new SnapshotError(`Could not reach ${url.hostname}. Check the address, or paste the page's HTML instead`, 502);
    }
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) {
      await response.body?.cancel();
      url = checkUrl(new URL(next, url).href);
      continue;
    }
    const chunks = [];
    let size = 0;
    try {
      for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > maxBytes) throw new SnapshotError("That file is too large to read", 413);
        chunks.push(chunk);
      }
    } catch (error) {
      if (error instanceof SnapshotError) throw error;
      throw new SnapshotError(`${url.hostname} stopped answering partway through`, 504);
    }
    return { url: url.href, status: response.status, type: response.headers.get("content-type") ?? "", body: Buffer.concat(chunks) };
  }
  throw new SnapshotError("That address redirects too many times");
}
