import { defineConfig, devices } from '@playwright/test';

const externalURL = process.env.PARTBRIDGE_BASE_URL;
const localURL = 'http://127.0.0.1:4175/PartBridge/';
const baseURL = (externalURL || localURL).replace(/\/?$/, '/');

// GitHub Pages hosts project assets under a path. Serving only this prefix
// makes a root-relative worker, font, catalog or WASM URL fail in local QA.
const serveDist = `python3 -c '
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
class ProjectSite(SimpleHTTPRequestHandler):
    def do_GET(self):
        if not self.path.startswith("/PartBridge/"):
            self.send_error(404)
            return
        self.path = self.path.removeprefix("/PartBridge")
        super().do_GET()
    def log_request(self, code="-", size="-"):
        if isinstance(code, int) and code >= 400 and self.path != "/favicon.ico":
            super().log_request(code, size)
handler = partial(ProjectSite, directory=os.path.abspath("dist"))
ThreadingHTTPServer(("127.0.0.1", 4175), handler).serve_forever()
'`;

export default defineConfig({
  testDir: './browser',
  timeout: 45000,
  expect: { timeout: 10000 },
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } }
  ],
  webServer: externalURL ? undefined : {
    command: serveDist,
    url: localURL,
    reuseExistingServer: !process.env.CI
  }
});
