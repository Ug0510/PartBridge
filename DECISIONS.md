# PartBridge decisions

## Adopted

- Start with U.S. dishwasher replacement parts and the existing light, motion-led PartBridge homepage.
- Require exact model or revision fit evidence independently of any replacement chain.
- Keep compatibility evidence distinct from current seller availability. A retailer listing can establish a fitment claim or a stock observation only within its recorded scope.
- Withhold an order recommendation when a required condition, usable reusable part, or evidence conflict is unresolved.

## Pending measurements

Evaluate pinned Relate 1.4.0 in browser WebAssembly and embedded Node. Compare the same catalog and queries, mobile/browser support, initialization latency, query latency, and hosting requirements. Both runtimes must produce the same safe decisions before selecting the public path.

## Release architecture

Use a static site with a dedicated browser worker and the pinned Relate WebAssembly package. The 26-model comparison took 462 ms to fetch, seed and return first coverage locally, with warm lookup p95 of 7 ms. Native and browser results matched. Provide the single-file native graph from the same catalog for inspection and keep native operation available for a future server deployment.

The first release uses a manually checked mix of manufacturer documents and retailer links. A documented third-party API can nominate candidates for later review. Exact fit and the conditions required for a complete order must each have evidence before a candidate enters release data.
