import { Parser, type Quad, type Term } from "n3";
import { NS, TEMP_NANOPUB_BASE } from "./pinned";

export type GraphRole = "head" | "assertion" | "provenance" | "pubinfo";

export interface ParsedNanopub {
  quads: Quad[];
  prefixes: Record<string, string>;
  nanopub: string;
  graphs: Record<GraphRole, string>;
  /** False when the nanopub IRI is still a temporary purl.org/nanopub/temp/ IRI. */
  signed: boolean;
}

export type ParseResult =
  | { ok: true; np: ParsedNanopub }
  | { ok: false; rule: "PARSE" | "GRAPHS"; message: string };

export function parseNanopub(trig: string): ParseResult {
  const prefixes: Record<string, string> = {};
  let quads: Quad[];
  try {
    quads = new Parser({ format: "application/trig" }).parse(trig, null, (prefix, iri) => {
      prefixes[prefix] = typeof iri === "string" ? iri : iri.value;
    });
  } catch (err) {
    return { ok: false, rule: "PARSE", message: `Not valid TriG: ${(err as Error).message}` };
  }

  const heads = quads.filter(
    (q) =>
      q.predicate.value === `${NS.rdf}type` &&
      q.object.value === `${NS.np}Nanopublication` &&
      q.graph.termType === "NamedNode",
  );
  if (heads.length !== 1) {
    return {
      ok: false,
      rule: "GRAPHS",
      message: `Expected exactly one "a np:Nanopublication" statement in a named head graph, found ${heads.length}.`,
    };
  }
  const nanopub = heads[0]!.subject.value;
  const head = heads[0]!.graph.value;

  const link = (predicate: string) =>
    quads
      .filter((q) => q.graph.value === head && q.subject.value === nanopub && q.predicate.value === predicate)
      .map((q) => q.object.value);
  const assertion = link(`${NS.np}hasAssertion`);
  const provenance = link(`${NS.np}hasProvenance`);
  const pubinfo = link(`${NS.np}hasPublicationInfo`);
  if (assertion.length !== 1 || provenance.length !== 1 || pubinfo.length !== 1) {
    return {
      ok: false,
      rule: "GRAPHS",
      message: "The head graph must link exactly one assertion, one provenance and one pubinfo graph.",
    };
  }

  const graphs = { head, assertion: assertion[0]!, provenance: provenance[0]!, pubinfo: pubinfo[0]! };
  const known = new Set(Object.values(graphs));
  if (known.size !== 4) {
    return { ok: false, rule: "GRAPHS", message: "Head, assertion, provenance and pubinfo must be four distinct graphs." };
  }
  const stray = [...new Set(quads.map((q) => q.graph).filter((g) => !known.has(g.value)).map(termLabel))];
  if (stray.length > 0) {
    return {
      ok: false,
      rule: "GRAPHS",
      message: `Statements outside the four nanopub graphs: ${stray.join(", ")}. Check the graph names (a missing or doubled "/" in this:/sub: is a known cause).`,
    };
  }

  return {
    ok: true,
    np: { quads, prefixes, nanopub, graphs, signed: !nanopub.startsWith(TEMP_NANOPUB_BASE) },
  };
}

function termLabel(t: Term): string {
  return t.termType === "DefaultGraph" ? "(default graph)" : `<${t.value}>`;
}
