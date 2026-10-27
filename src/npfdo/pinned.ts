// Pinned values for np-FDO core v0.1.
// Source: npfdo-skills/skills/npfdo-mint/reference/pinned.md (copied, not typed from memory).

export const NS = {
  rdf: "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  rdfs: "http://www.w3.org/2000/01/rdf-schema#",
  xsd: "http://www.w3.org/2001/XMLSchema#",
  owl: "http://www.w3.org/2002/07/owl#",
  np: "http://www.nanopub.org/nschema#",
  npx: "http://purl.org/nanopub/x/",
  nt: "https://w3id.org/np/o/ntemplate/",
  npfdo: "https://w3id.org/npfdo/terms/",
  bibo: "http://purl.org/ontology/bibo/",
  skos: "http://www.w3.org/2004/02/skos/core#",
  dct: "http://purl.org/dc/terms/",
  dcat: "http://www.w3.org/ns/dcat#",
  prov: "http://www.w3.org/ns/prov#",
  fdof: "https://w3id.org/fdof/ontology#",
  spdx: "http://spdx.org/rdf/terms#",
  faiaOnt: "https://w3id.org/faia-framework/faia_ont/",
  faiaVocab: "https://w3id.org/faia-framework/faia_vocab/",
} as const;

export const TEMP_NANOPUB_BASE = "http://purl.org/nanopub/temp/";
export const TRUSTY_NANOPUB_RE = /^https:\/\/w3id\.org\/np\/RA[A-Za-z0-9_-]{43}$/;
export const ORCID_RE = /^https:\/\/orcid\.org\/\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;

// pinned.md §1, object #1: the dct:conformsTo value of every record.
export const SPEC_RECORD = "https://w3id.org/np/RAYTT7oW0dbPdx3PqIA1m9XBLRGYVqmAhzLY7vLTMG1GI";

// pinned.md §2: copied verbatim into every record's pubinfo.
export const TEMPLATE_LINKS: Record<string, string[]> = {
  [`${NS.nt}wasCreatedFromTemplate`]: [
    "https://w3id.org/np/RA5OrG1-PCAa3Z4kTLKTxq8lhgNAsopAtQM5h0-xj3MSA/template",
  ],
  [`${NS.nt}wasCreatedFromProvenanceTemplate`]: [
    "https://w3id.org/np/RA7lSq6MuK_TIC6JMSHvLtee3lpLoZDOqLJCLXevnrPoU",
  ],
  [`${NS.nt}wasCreatedFromPubinfoTemplate`]: [
    "https://w3id.org/np/RAQV2LjRzG8BQ8wXb6Kbyytc8vVAUeS4pFdoOkG2WA_yI/template",
    "https://w3id.org/np/RA-N4_kFxcruvBTlo1yJv29E4SLOXsx5KO_th69PprMrA",
    "https://w3id.org/np/RALmzqHlrRfeTD8ESZdKFyDNYY6eFuyQ8GAe_4N5eVytc",
    "https://w3id.org/np/RACJ58Gvyn91LqCKIO9zu1eijDQIeEff28iyDrJgjSJF8",
  ],
};

// SKILL.md step 1, slot C1: the v0.1 type choice list.
export const REFERENT_TYPES = [
  `${NS.bibo}Conference`,
  `${NS.bibo}Specification`,
  `${NS.skos}ConceptScheme`,
  `${NS.npfdo}SlideDeck`,
  `${NS.npfdo}Skill`,
];
// Vocabulary-term records (bootstrap term set §3): outside the choice list, a permitted extension.
export const TERM_RECORD_TYPE = `${NS.owl}Class`;

export const SIGNATURE_PREDICATES = [
  `${NS.npx}signedBy`,
  `${NS.npx}hasSignature`,
  `${NS.npx}hasPublicKey`,
  `${NS.npx}hasSignatureTarget`,
];

// pinned.md §4: FAIA predicates, ranges and values.
export const FAIA = {
  flag: `${NS.faiaOnt}faiaFlag`,
  activityCode: `${NS.faiaOnt}activityCode`,
  systemAttribution: `${NS.faiaOnt}systemAttribution`,
  systemVersion: `${NS.faiaOnt}systemVersion`,
} as const;

export const FAIA_FLAGS = ["HCC", "AAC", "AIG"].map((c) => `${NS.faiaVocab}${c}`);
export const FAIA_ACTIVITY_CODES = [
  "Co-Creation",
  "Contribution",
  "Enhancement",
  "Refinement",
  "Transformation",
  "Analysis",
].map((c) => `${NS.faiaVocab}${c}`);
// The eight STM-* codes share the faia_vocab base; pinned.md lists them only by example.
export const FAIA_STM_CODE_RE = /^https:\/\/w3id\.org\/faia-framework\/faia_vocab\/STM-[A-Za-z]+$/;

export const IANA_MEDIA_TYPE_RE = /^http:\/\/www\.iana\.org\/assignments\/media-types\/[^/]+\/[^/]+$/;
