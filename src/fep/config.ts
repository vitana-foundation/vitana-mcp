// AUTHOR: Erik Schultes (ORCID: 0000-0001-8888-635X)
// SESSION: Making MAC FAIR/Dec 9 webinar preparations (5)
// DATE: 2026-12-08
// URL: https://claude.ai/chat/84c1e521-7107-440a-8ba1-6229af4f0c08
// CREATED_AT: P08/R08
// DESCRIPTION: Pinned values of the MCP FAIR Endpoint tools. Every value is copied from a source file:
//   root.ttl and mac-access.ttl hashes from the agent pack SHA256SUMS (mcp-fep-agent-pack-v0_1); #14 from
//   MINTING_LOG_rows_round14_S.md; the Trusty URIs of the live corpus from roundS-signed.tsv (7 December 19:12);
//   the MAC record numbers from mac_records_manifest.tsv.

export const NP = "http://www.nanopub.org/nschema#";
export const NPX = "http://purl.org/nanopub/x/";
export const NPA = "http://purl.org/nanopub/admin/";
export const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
export const RDFS_LABEL = "http://www.w3.org/2000/01/rdf-schema#label";
export const DCT = "http://purl.org/dc/terms/";
export const DCAT = "http://www.w3.org/ns/dcat#";
export const FDOF = "https://w3id.org/fdof/ontology#";
export const ODRL = "http://www.w3.org/ns/odrl/2/";
export const SH = "http://www.w3.org/ns/shacl#";
export const FDO_RECORD = "https://w3id.org/npfdo/terms/FDORecord";
export const ACCESS_RIGHT = "http://publications.europa.eu/resource/authority/access-right/";

/** The specification record (#1), the C6 anchor. */
export const SPEC_RECORD = "https://w3id.org/np/RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GI";
/** The root FDO profile (#14): the record whose materialisation is root.ttl. */
export const ROOT_PROFILE_RECORD = "https://w3id.org/np/RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM";

export interface PinnedShape {
  id: "root" | "mac-access";
  file: string;
  sha256: string;
  iri: string;
  /** The np-FDO record that publishes the shape, where one exists. */
  record: string | null;
}

export const SHAPES: Record<PinnedShape["id"], PinnedShape> = {
  root: {
    id: "root",
    file: "root.ttl",
    sha256: "f78fb6f2836603c2f173092a9bb810ec43e004bef2dec07601da2089d213739d",
    iri: "https://w3id.org/npfdo/shapes/root",
    record: ROOT_PROFILE_RECORD,
  },
  "mac-access": {
    id: "mac-access",
    file: "mac-access.ttl",
    sha256: "2f7a4a2c8a79a5b55a79bd63cc7c9849dfb7e61106fccf9b0296df0e8f7d5158",
    iri: "https://w3id.org/lmac/shapes/access",
    record: null, // draft v0.3; its shape record is not published yet
  },
};

const NPB = "https://w3id.org/np/";
const TRUSTY_CODE_RE_LOCAL = /^RA[A-Za-z0-9_-]{43}$/;
const tu = (code: string) => NPB + code;

/** The 17 MAC records: live successors and superseded originals (roundS-signed.tsv, mac_records_manifest.tsv). */
export const MAC_RECORDS: ReadonlySet<string> = new Set(
  [
    // live (round S successors) and the originals they supersede, nos. 19 to 34 and 36
    "RAFcT5C7EplEeFQe-cP5oka-qTUaXmnMcMHXYT4BKdMgc", "RAqPI5P_bjQXJil1M2jl_pCUQ9aSEJ0SxRcf24SRcLnHQ",
    "RAY1bI3vVE2ZTj5gat275oZd97uBgIxMwkFB_wzvo4Vzw", "RAm3CS1M27WCfjNRHgSjDIUWx5_sU6gVbhio9spWbWNJw",
    "RAk8AYTSbBqyy-6WrNosL16vh3vkhJ82p7kysLOtfdXws", "RANoZg482wOXmVt5IdP9UAsQPpV-EkerEtNZUOwEPvxys",
    "RAZRSZ2hhllOjmoqbjpb1wfTcEqnWahcU38mxB7UPo-7o", "RAYIDlHELNKqfwdMZ8IJYaluNbWIWDTneyWrbZ7ErrUx8",
    "RAMiju5v1qKVP8GdqIHquuztSzHv3YHNvqrpo0Sjy9LJ4", "RAibx8iC6Df4QYq4Cm8OT4d65LvZ_aicvn6g4RfwAZHEg",
    "RA3no7o8IGbIX82BKHXyFpcxiw-9QFDXzjdAN1XP9fBjY", "RAzS5L9W8y0xe4q0bAsbNTAzV-kPIbHnn1oo-156bTPBI",
    "RAvXyPKUF36-7IVeEh0Oay0tpqgz01avsK3lT0puPJmhk", "RAaEF52dMxL-hbjyPrZ9DjpDPa-STGa_QmPwTLyA9WPPU",
    "RAtlciiJTf49hTdUS0FZF1uQ4RaiBfasubL8Ngr1e3hqM", "RAixLg6DOVRKTWwzIpWEswbb46L7eMI0Ept4tx_DOWay0",
    "RAk5FuBSDrq_5rwEiwv7Ol9wbc_A2qNfZy0iXFYo_oPsk", "RAuF-GajVYiGMfrGp9ns2gQz00QoIRhmoA0znjFk2z76M",
    "RAJRi9Njqfr59e7iKjoPvZ2uNlMkfs_CT5I5fS8Oyxi9M", "RAbDdgfvyAP2kohpOd3xbb2BjNft_kfYO4uDrlIHExucQ",
    "RA7d6PDpiFiH_gs5cbT9nH2exrT0CFK2EOs0_xXAYH9P0", "RA3w8L1vjnuqsHe70YvSLlH1BtpvaFu2ZJuHyswsBu96A",
    "RAgXd2UE8TCk0m9MprtrrHjDnco8unhHPUjkquw_ffhbY", "RAxf3mkWuOlR3uXCLKkWJqwyQ_-Kns8mkXAVV8IGAr5CI",
    "RAcMTncufeYuInAL1dVdNzHSA43L6FB_huNKPhf-vXJc8", "RA6jJzoyjLdG8Ze6TjRt2rtziwdjH1dHHhAGVkvpH2KpM",
    "RAu8Jda2fRN8_E2MrPD3yTQShWTUJkGwXRw8udxA87o3c", "RAVv6P8-Lat4y8xliAZ3w3DsieLJkx18PY6rPhd4euaiQ",
    "RAs_KbIQfBK99yifwrN0C9lybPTMNcuLIz853IyPHD1Iw", "RAZsKWQZSPfxgYOn3dZpUE86_PRNPTPsG4Nm0ENZCYxv8",
    "RAMtO4fGf0gadX9Ry2cYM7uZ2mpab25a7aqQokDv2Nnxg", "RA0JOwWZKWJxzhvnMIZJwrVvXrkZGq5EronTksswWLMRU",
    "RAR9l9tTakb55b4bZZKIRh54uRBjA2y-VdoalPOXOUseY", "RAEz9UbqLY89iJyQRgfkeqfNzGcL8yqJO7bYElyJ0A5j0",
  ].map(tu),
);

/** Scope of fep_find_records for 9 December: the 34 live latest versions (#1, #14 and the 32 round-S successors). */
export const LIVE_SCOPE: readonly string[] = [
  "RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GI", "RAIM_wkbf71re7T6KNmwIDrIiqcHdLN2PUDJHhl81aLIM",
  "RA3QZ-UDvKHmdr0hx7g18l6qo_3hFO5ix091C4EUSZgTI", "RAXp4KRYlgPpDldiDy4pMgT1XOwkarRi_kP3V60LY1LSo",
  "RAND_GwnRfQ7mFtr4fUspci3rYOsz58BPH-3CRqpSr76M", "RA5Flt-yXBX3O1HXjhkmiutbm9dNskIdVsBkN6IJ6lmA0",
  "RAl_8m66xGoG3VHOiYbtJo2IF7CLJY00LKXKemn8M9Iu4", "RAEOCzovhd0yy8D_4bLdxjUWEBJp7cbvY-VGrBdsDQMiE",
  "RAxzlWi9mXRqIW-1LufJ0NF_asGSb70KvlY-nx6TCuZUw", "RA9tFvTztDblWZwOj6vghskdVqn2nblRHzj2ghwQ7SnSI",
  "RAD5tpj9INuAKvEAQB-MM3be4TSK9rhEWkIEH_Ozt08uE", "RAFcT5C7EplEeFQe-cP5oka-qTUaXmnMcMHXYT4BKdMgc",
  "RAY1bI3vVE2ZTj5gat275oZd97uBgIxMwkFB_wzvo4Vzw", "RAk8AYTSbBqyy-6WrNosL16vh3vkhJ82p7kysLOtfdXws",
  "RAZRSZ2hhllOjmoqbjpb1wfTcEqnWahcU38mxB7UPo-7o", "RAMiju5v1qKVP8GdqIHquuztSzHv3YHNvqrpo0Sjy9LJ4",
  "RA3no7o8IGbIX82BKHXyFpcxiw-9QFDXzjdAN1XP9fBjY", "RAvXyPKUF36-7IVeEh0Oay0tpqgz01avsK3lT0puPJmhk",
  "RAtlciiJTf49hTdUS0FZF1uQ4RaiBfasubL8Ngr1e3hqM", "RAk5FuBSDrq_5rwEiwv7Ol9wbc_A2qNfZy0iXFYo_oPsk",
  "RAJRi9Njqfr59e7iKjoPvZ2uNlMkfs_CT5I5fS8Oyxi9M", "RA7d6PDpiFiH_gs5cbT9nH2exrT0CFK2EOs0_xXAYH9P0",
  "RAgXd2UE8TCk0m9MprtrrHjDnco8unhHPUjkquw_ffhbY", "RAcMTncufeYuInAL1dVdNzHSA43L6FB_huNKPhf-vXJc8",
  "RAu8Jda2fRN8_E2MrPD3yTQShWTUJkGwXRw8udxA87o3c", "RAs_KbIQfBK99yifwrN0C9lybPTMNcuLIz853IyPHD1Iw",
  "RAMtO4fGf0gadX9Ry2cYM7uZ2mpab25a7aqQokDv2Nnxg", "RAR9l9tTakb55b4bZZKIRh54uRBjA2y-VdoalPOXOUseY",
  "RAplVVSRK3Ni7H8sw6pvRJ1GIHfH_bMdVPnvQg9oYamzE", "RAwWq_JGOKM3EkFwbZU1LARRrnTcUWl--kkpfyttFrxD8",
  "RANIhMKH6URwTGUC4p4c8CgwZojoXrgo-FcWCdAN_gzPI", "RAHkQnFJSe_F934KDFLX_xW9h-6v0EIOtyBUUytCYE7Mw",
  "RAgyh_gyrpGotSBPBPp6lQl8S4pWIhA6f87Og6e-DQoKU", "RA1l9sQnspNnrlR6Glr2cGVz2du-XOb95hfSpK-udIt_s",
].map(tu).concat(
  // Records published after 7 December (Demo 2 and 3, tool definitions): Trusty URIs, comma-separated, without code change.
  (process.env.FEP_EXTRA_SCOPE ?? "").split(",").map((x) => x.trim()).filter(Boolean)
    .map((x) => (x.startsWith("https://w3id.org/np/") ? x : tu(x)))
    .filter((x) => TRUSTY_CODE_RE_LOCAL.test(x.slice("https://w3id.org/np/".length))),
);

/** Hosts fep_resolve may contact. Redirects to any other host are refused. */
export const RESOLVE_ALLOWLIST: readonly string[] = (process.env.FEP_RESOLVE_HOSTS ??
  "w3id.org,registry.petapico.org,registry.knowledgepixels.com,server.np.trustyuri.net,np.knowledgepixels.com")
  .split(",").map((h) => h.trim()).filter(Boolean);

export const RESOLVE_MAX_BYTES = Number(process.env.FEP_RESOLVE_MAX_BYTES ?? 1_000_000);
export const RESOLVE_TIMEOUT_MS = Number(process.env.FEP_RESOLVE_TIMEOUT_MS ?? 15_000);

/** SPARQL endpoint of Nanopub Query. To be confirmed in the first live test (agent pack §4, R-86). */
export const SPARQL_ENDPOINT = process.env.FEP_SPARQL_ENDPOINT ?? "https://query.knowledgepixels.com/repo/full";
export const SPARQL_TIMEOUT_MS = Number(process.env.FEP_SPARQL_TIMEOUT_MS ?? 20_000);

export const TRUSTY_CODE_RE = /^RA[A-Za-z0-9_-]{43}$/;
