# PartBridge test report

## Release candidate

- **32 Node tests passed.** Checks exercised native Relate, exact-model rules, the sourced Kenmore two-hop chain, conditional hardware, contradictory or missing evidence, and stale seller observations. Isolated mutation fixtures also tested rejected paths.
- **25 browser tests passed.** Playwright used desktop Chromium, Firefox, and WebKit, plus touch profiles in Chromium and WebKit. Tests ran under a project URL prefix and covered the real worker, Kenmore and Dacor lookups, negative decisions, keyboard navigation, and reduced motion.

## Runtime comparison

Measured on the development Mac with Node 22, Relate 1.4.0, and headless Chromium served on loopback. Cold measurements include graph initialization and the first coverage query. The browser measurement includes its local fetch and worker startup. Warm p95 uses 40 repair lookups per runtime. The benchmark compares graph coverage and full repair results between runtimes.

| Catalog | Models | Native cold | Browser cold | Native p95 | Browser p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reviewed release | 26 | 438 ms | 462 ms | 6.03 ms | 7 ms |
| Synthetic load | 100 | 400 ms | 891 ms | 13.33 ms | 7.8 ms |
| Synthetic load | 1,000 | 3,694 ms | 4,230 ms | 28.32 ms | 18.9 ms |

The 100- and 1,000-model datasets are generated benchmark inputs. Actual data coverage uses the first row. These timings represent one workstation and local test conditions.

Run `npm run build`, serve the output with `npm run preview`, then run `npm run benchmark` in a second terminal.

## Public deployment verification

An anonymous client received HTTP 200 for the homepage, catalog, worker, and WebAssembly module. The catalog, worker, and WebAssembly bytes matched the local release. The server sent the module as `application/wasm`. The public browser suite then passed all 25 checks across the same five profiles.

The first hosted Firefox run reported a rejected cookie from the managed hosting edge after its application assertions passed. The test now excludes that exact edge diagnostic on Sites domains while watching application exceptions and worker console errors.

A single anonymous desktop Chromium sample loaded in 395 ms and completed the first verified lookup in 2,458 ms. A Pixel 7 browser profile on the same Mac measured 238 ms and 2,221 ms. These samples characterize this host and network only.

Published code commit `ba6428b7e489fedd8c939e5a5aa45495f970314c`. The native release store reopened read-only with 26 models and 29 fit rules and resolved the documented Kenmore two-hop case.

[Live application](https://partbridge.creamyverbena4.chatgpt.site/) · [Publication CI](https://github.com/Ug0510/PartBridge/actions/runs/46707940340)
