# PartBridge data sources

## Verified initial facts

| Source | Evidence | Scope |
| --- | --- | --- |
| [Repair Clinic Kenmore 665.1684991](https://www.repairclinic.com/ProductDetail/176070/c32) | Exact model lists upper rack W11838893. | Exact model fit evidence from a retailer. |
| [Whirlpool W11838893](https://www.whirlpoolparts.com/PartDetail/Upper-Dishrack-Assembly/W11838893/5071400) | W11838893 replaces W11169039. A fixed-height old rack requires the original rollers to be transferred. | Manufacturer-branded part listing. The roller condition applies when the rack type is known and the original rollers can be used. |
| [Dacor ED/ID30 catalog, page 9](https://www.dacorparts.com/content/DacorLookups/ED30%20ID30.pdf#page=9) | Dacor specifies 106543-01 for ED30 revisions A and B, excludes 100979, and calls for retrofit kit 106544 when the rack and slides have never been replaced. | Manufacturer-authored catalog hosted by a third-party distributor. |
| [Parts Dr ED30SCP listings](https://partsdr.com/appliance-models/ed30scp-dacor-dishwasher/parts) | The listing showed the specified rack and retrofit kit as unavailable when reviewed. | Seller-specific observation. It does not establish market-wide availability. |

## Source use

The starter catalog uses manually reviewed factual identifiers, concise paraphrases, and source links. Public visibility alone does not establish permission for bulk fetching or republication. A feed or adapter requires documented authorization, a permitted scope, and source-specific limits. Unresolved records stay out of the production export.

## Open questions

- Which manufacturer, retailer, or distributor will authorize machine-readable bulk use?
- Which additional exact-model and component combinations can be verified with fit evidence and independently checked conditions?
- How often can permitted seller availability be refreshed?

## Expansion and permission checks

- Eight manufacturer PDFs identify 22 exact Whirlpool models and the original upper rack used by each model. Whirlpool Parts links original numbers W10826746 and W10164198 to W11838893 and describes the fixed-height rack roller requirement. The results cover the identified models and require confirmation of installed hardware. [Model groups](catalog/whirlpool-model-groups.json) · [Replacement listing](https://www.whirlpoolparts.com/PartDetail/Upper-Dishrack-Assembly/W11838893/5071400)
- Independent model and component sources support the Kenmore 665.1684993 two-hop case, Whirlpool WDT730PAHZ0 rack and adjuster, and Whirlpool WDP540HAMZ0 spray arm. [Reviewed additions and source URLs](catalog/candidates.json)
- The discovery tool uses the documented PartAnswers API. Its two pilot results retain source attribution and the stated CC BY 4.0 license. They remain in staging pending independently verified fit and installation evidence. [API specification](https://partanswers.com/api/openapi.json) · [Staging records](staging/partanswers-dishwasher-pilot.json)
- Retail parts sites are consulted for factual identifiers and linked evidence. Access limitations and terms make them unsuitable for unapproved bulk collection. [Whirlpool Parts terms](https://www.whirlpoolparts.com/General/Terms-Of-Use) · [Repair Clinic terms](https://www.repairclinic.com/terms-and-conditions) · [PartSelect terms](https://www.partselect.com/Terms/)

## Competitive reference

PartSelect offers model lookup and exploded diagrams. Appliance Part Help exposes fit levels and evidence freshness. PartBridge focuses on repair-dependent decisions, required kits or reused hardware, and evidence scoped to the exact appliance. [PartSelect help](https://www.partselect.com/help) · [Appliance Part Help methodology](https://applianceparthelp.com/methodology/)

Burke America's Repair Intelligence API and Encompass's customer integration are potential licensed sources. Their public descriptions establish available services. Verify access, downstream display permission, caching limits, and redistribution rights before adding a connector. [Burke America API](https://bapg.developer.azure-api.net/) · [Encompass integration](https://solutions.encompass.com/leveraging-technology-in-parts-distribution/)
