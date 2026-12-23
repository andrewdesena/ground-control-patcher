const assert = require("node:assert/strict");
const { join } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.addInitScript(() => {
      const midi = window.testMidi = { present: false, requests: [], sent: [] };
      Object.defineProperty(navigator, "requestMIDIAccess", { value: async (options) => {
        midi.requests.push(options);
        const output = {
          name: "Shuttle Control", state: "connected", async open() {},
          send(bytes) { midi.sent.push([...bytes]); },
        };
        return { sysexEnabled: true, outputs: new Map(midi.present ? [["shuttle", output]] : []) };
      } });
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const url = new URL(process.env.GC_TEST_URL || pathToFileURL(join(__dirname, "../../index.html")));
    url.hash = "editor";
    await page.goto(url.href);
    const editor = page.locator("gc-editor");
    const preview = editor.getByRole("button", { name: "Export Cargo4 preset" });
    const dialog = editor.getByRole("dialog");
    const transfer = dialog.getByRole("button", { name: "Transfer to Shuttle", exact: true });

    await editor.locator("#ccNumber").fill("64");
    await editor.locator("#addCC").click();
    await preview.click();
    assert.equal(await transfer.count(), 0, "reserved-only mapping cannot be transferred");
    await page.keyboard.press("Escape");
    await editor.locator("#ccNumber").fill("74");
    await editor.locator("#addCC").click();
    await preview.click();
    assert.match(await dialog.innerText(), /replace.*current preset/i);
    await page.keyboard.press("Escape");
    assert.deepEqual(await page.evaluate(() => testMidi.requests), [], "cancel never requests MIDI");

    await preview.click();
    await transfer.click({ timeout: 2000 });
    await editor.getByText(/Shuttle Control not found/).waitFor({ state: "visible", timeout: 2000 });
    assert.deepEqual(await page.evaluate(() => testMidi.sent), []);

    await page.evaluate(() => { testMidi.present = true; });
    await preview.click();
    await dialog.getByLabel("CC output mode").selectOption("smoothed-bi");
    await dialog.getByLabel("MIDI channel").selectOption("3");
    await transfer.click();
    await editor.getByText(/queued.*verify/i).waitFor({ state: "visible", timeout: 2000 });
    const { requests, sent } = await page.evaluate(() => testMidi);
    assert.deepEqual(requests, [{ sysex: true }, { sysex: true }]);
    assert.deepEqual(sent, [[
      0xf0, 0x00, 0x01, 0x12, 0x35, 0x00, 2, 20, 74,
      ...Array(15).fill([100, 0, 0]).flat(), 0, 0xf7,
    ]]);
    assert.deepEqual(errors, []);
    console.log("Shuttle transfer UI passed: cancel, missing device, selected mapping, and exact SysEx.");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
