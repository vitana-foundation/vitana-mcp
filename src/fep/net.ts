// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: Network access of the MCP FAIR Endpoint: allowlisted HTTPS fetch with manual redirects, size cap and
//   timeout; SPARQL SELECT against Nanopub Query. Both take an injectable fetch so that tests run offline.
import { RESOLVE_ALLOWLIST, RESOLVE_MAX_BYTES, RESOLVE_TIMEOUT_MS, SPARQL_ENDPOINT, SPARQL_TIMEOUT_MS } from "./config";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class NetError extends Error {}

const allowed = (url: URL) => url.protocol === "https:" && RESOLVE_ALLOWLIST.includes(url.hostname);

/** GET with Accept: application/trig; follows at most five redirects, each to an allowlisted host. */
export async function fetchRecordBytes(start: string, doFetch: Fetch = fetch): Promise<{ url: string; bytes: Uint8Array; contentType: string }> {
  let url = new URL(start);
  for (let hop = 0; hop <= 5; hop++) {
    if (!allowed(url)) throw new NetError(`Refused: ${url.host} is not on the resolver allowlist.`);
    const res = await doFetch(url.toString(), {
      headers: { accept: "application/trig" },
      redirect: "manual",
      signal: AbortSignal.timeout(RESOLVE_TIMEOUT_MS),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new NetError(`Redirect without Location from ${url.host}.`);
      url = new URL(loc, url);
      continue;
    }
    if (!res.ok) throw new NetError(`${url.host} answered HTTP ${res.status}.`);
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > RESOLVE_MAX_BYTES) throw new NetError(`Record larger than ${RESOLVE_MAX_BYTES} bytes.`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > RESOLVE_MAX_BYTES) throw new NetError(`Record larger than ${RESOLVE_MAX_BYTES} bytes.`);
    return { url: url.toString(), bytes: buf, contentType: res.headers.get("content-type") ?? "" };
  }
  throw new NetError("More than five redirects.");
}

export type Binding = Record<string, { type: string; value: string } | undefined>;
export type Sparql = (query: string) => Promise<Binding[]>;

/** SPARQL SELECT over HTTP (SPARQL 1.1 Protocol, POST with application/sparql-query). */
export function httpSparql(endpoint = SPARQL_ENDPOINT, doFetch: Fetch = fetch): Sparql {
  return async (query) => {
    const res = await doFetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/sparql-query", accept: "application/sparql-results+json" },
      body: query,
      signal: AbortSignal.timeout(SPARQL_TIMEOUT_MS),
    });
    if (!res.ok) throw new NetError(`SPARQL endpoint answered HTTP ${res.status}.`);
    const json = (await res.json()) as { results?: { bindings?: Binding[] } };
    return json.results?.bindings ?? [];
  };
}
