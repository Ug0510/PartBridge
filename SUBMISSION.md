# PartBridge hackathon submission

[Live application](https://partbridge.creamyverbena4.chatgpt.site/) · [Public repository](https://github.com/Ug0510/PartBridge) · [Inspectable Relate graph](catalog/partbridge.rl)

## Description

PartBridge gives homeowners a documented replacement decision for a dishwasher part. It resolves the exact model and revision, follows part supersessions in Relate, and asks the hardware questions that change what the owner needs. The result names the replacement, any additional hardware, what to keep, and the supporting source links. When the catalog cannot support a purchase decision, the app explains what to check.

The reviewed catalog covers 26 distinct dishwasher model numbers and 29 fit rules. Relate runs in a local WebAssembly worker. The repo includes the matching inspectable native store and independent graph and browser checks.

## Walkthrough script

1. Open the homepage and choose **Find a part**. Explain that a shared-looking dishwasher rack can require different hardware on another model.
2. Enter Kenmore **665.1684993** and part **3372830**. Choose a fixed-height rack and confirm usable rollers. Show **3372830 → W11169039 → W11838893**, the roller instruction, and the exact sources.
3. Look up **Dacor ED30**, select revision **A**, and indicate the rack and slides are original. Show assembly **106543-01** and kit **106544**. Point to individual seller status and the date of its observation.
4. Go back and indicate uncertainty. Show how the finder withholds purchasing advice. Finish with the public repository and native store.

## Judging evidence

| Criterion | Evidence |
| --- | --- |
| Relate and connected context | Cypher traverses the two-hop chain and looks up sourced fit rules, conditions, and hardware requirements. |
| Functionality and completeness | The mobile-ready finder covers complete and unresolved repair flows. |
| Usefulness | Exact replacement, required kit, and reuse instructions come with shop and documentation links. |
| Documentation and reproducibility | The public repository includes setup commands, the native graph, example queries, and test evidence. |
| Creativity | A repair-specific evidence graph ties hardware configurations to purchase guidance. |

## Implementation disclosure

Codex assisted with implementation, tests, documentation, and source research. Image generation created the conceptual homepage illustrations. Developer-reviewed factual sources are recorded separately from those visuals. The live recommendation path runs Relate and explicit catalog rules without an LLM, account, or API key.

[Rules](https://relate.devpost.com/rules) · [Submission checklist](https://relate.devpost.com/) · [Setup](README.md) · [Test report](TEST_REPORT.md)
