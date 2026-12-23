/* Editor download test: no vendor firmware, SD card or network server required. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const url = pathToFileURL(path.join(__dirname, "../../index.html"));
    url.hash = "editor";
    await page.goto(url.href);
    const editor = page.locator("gc-editor");
    await editor.locator("#viewport").waitFor({ state: "visible" });
    const cargo = editor.getByRole("button", { name: "Export Cargo4 preset" });
    const dialog = editor.getByRole("dialog", { name: "Export Cargo4 preset" });
    const downloadButton = dialog.getByRole("button", { name: "Download JSON" });
    const addCC = async (n) => {
      await editor.locator("#ccNumber").fill(String(n));
      await editor.locator("#addCC").click();
    };
    assert.equal(await cargo.isDisabled(), true);
    await addCC(64);
    await cargo.click();
    assert.match(await dialog.innerText(), /CC 64.*reserved/i);
    assert.equal(await downloadButton.count(), 0);
    await page.keyboard.press("Escape");
    await addCC(74);
    await addCC(7);
    await cargo.click();
    assert.match(await dialog.innerText(), /CV 1: CC 7; CV 2: CC 74/);
    assert.match(await dialog.innerText(), /CC 64.*reserved/i);
    await dialog.getByLabel("CC output mode").selectOption("smoothed-bi");
    await dialog.getByLabel("MIDI channel").selectOption("3");
    const [download] = await Promise.all([page.waitForEvent("download"), downloadButton.click()]);
    assert.match(download.suggestedFilename(), /-cargo4\.json$/);
    const { data } = JSON.parse(fs.readFileSync(await download.path(), "utf8"));
    assert.deepEqual(data[0][0], { channel: 2, type: 20, value: 7 });
    assert.deepEqual(data[0][1], { channel: 2, type: 20, value: 74 });
    assert.deepEqual(data[0][2], { channel: 100, type: 0, value: null });
    for (const cc of [7, 74, 64]) {
      assert.equal(await editor.locator(`[data-lane="${cc}"]`).count(), 1);
      await editor.locator("#undo").click();
    }
    assert.equal(await cargo.isDisabled(), true);
    assert.deepEqual(errors, []);
    console.log("PASS Cargo4 mapping preview, reserved-only warning, MIDI mode/channel and JSON download");
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
