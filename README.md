# PartBridge

PartBridge helps a homeowner decide which dishwasher part to buy and which hardware to keep. Enter the full appliance model and, optionally, an old part number. The finder checks the model, asks about the installed hardware, and shows a parts list with source links. It runs in the browser without an account or an API key.

## Run locally

Use Node.js 22 or newer, npm, and Python 3. From the project directory, run:

```sh
npm ci
npm test
npm run build
npm run preview
```

Open [the local PartBridge site](http://127.0.0.1:8000/). The build prints the catalog size and prepares the site, its WebAssembly engine, and its data under `dist/`. Use an HTTP server so the browser can load the module worker.

### Try one lookup

1. Open **Find a part**. Enter Kenmore model **665.1684993** and old part **3372830**.
2. Choose the fixed-height rack and confirm the original rollers are usable. The result traces **3372830 → W11169039 → W11838893** and tells you to transfer the rollers.
3. Try the same lookup with damaged rollers. The result identifies the hardware that still needs confirmation before ordering. Open the source links to inspect the evidence behind the decision. [Kenmore model diagram](https://www.searspartsdirect.com/model/1d5sfsklww-000582/kenmore-6651684993-dishwasher-parts) · [Whirlpool replacement listing](https://www.whirlpoolparts.com/PartDetail/Upper-Dishrack-Assembly/W11838893/5071400)

## Covered repairs

The reviewed catalog contains **26 distinct dishwasher model numbers and 29 model/revision/component fit rules**. These include 23 Whirlpool models, two Kenmore models, and one Dacor model. Dacor ED30 revisions A and B count as one model. The finder’s **Browse supported models** control reads its list from the running graph. Seller availability is a dated observation and older records direct the customer to check with that seller. [Data sources](DATA_SOURCES.md)

## How PartBridge uses Relate

Each fit rule connects an exact model and revision to its component, replacement part, required checks, and supporting documents. Cypher traverses replacement paths and retrieves the installation rules. JavaScript evaluates the customer’s answers. The web app uses Relate 1.4.0 in a dedicated WebAssembly worker. The matching native single-file store gives reviewers a persistent copy of the graph to inspect. [Architecture and sample Cypher](ARCHITECTURE.md)

## Reproduce the store and browser checks

After `npm run build`, rebuild the inspectable store from the exact release JSON and run browser checks:

```sh
npm run store -- dist/catalog/catalog.json catalog/partbridge.rl
npx playwright install chromium firefox webkit
npm run test:browser
```

On Linux installations missing browser system libraries, use `npx playwright install --with-deps chromium firefox webkit`. The tests start a local server on port 4175 and exercise the site under a project subpath. Set `PARTBRIDGE_BASE_URL` to run them against an already deployed build. [Persistent graph](catalog/partbridge.rl) · [Test report](TEST_REPORT.md) · [Hackathon walkthrough](SUBMISSION.md)
