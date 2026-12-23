const assert = require("node:assert/strict");
const test = require("node:test");
const { generatePreset } = require("../../assets/cargo4-preset.js");

test("maps CC lanes in input order without changing the lane list", () => {
  const lanes = Object.freeze([74, 1, 2]);
  const { preset } = generatePreset(lanes);
  assert.deepEqual(preset.data[0][0], { channel: 100, type: 19, value: 74 });
  assert.equal(preset.data[0][1].value, 1);
  assert.equal(preset.data[0][2].value, 2);
});

test("skips reserved controllers and CC 0 (Cargo4's wildcard) without taking CV slots", () => {
  const reserved = [0, 5, 6, 11, 12, 13, 14, 28, 29, 35, 48, 49, 50, 64, 72, 73];
  const { preset, skipped } = generatePreset([74, ...reserved, 1]);
  assert.deepEqual(skipped, reserved.map((cc) => ({ cc, reason: cc === 0 ? "wildcard" : "reserved" })));
  assert.equal(preset.data[0][1].value, 1);
});

test("serializes one Cargo4 editor-model preset with sixteen output rows and flags", () => {
  const { preset } = generatePreset([74]);
  const json = JSON.parse(JSON.stringify(preset));
  assert.deepEqual(Object.keys(json), ["page", "data"]);
  assert.equal(json.page, 0);
  assert.equal(json.data.length, 1);
  const { 0: first, ...rest } = json.data[0];
  assert.deepEqual(first, { channel: 100, type: 19, value: 74 });
  const inactive = { channel: 100, type: 0, value: null };
  assert.deepEqual(rest, {
    1: inactive, 2: inactive, 3: inactive, 4: inactive, 5: inactive,
    6: inactive, 7: inactive, 8: inactive, 9: inactive, 10: inactive,
    11: inactive, 12: inactive, 13: inactive, 14: inactive, 15: inactive,
    "host-loopback": false,
    "route-host-dev": false,
    "route-dev-host": false,
    keep_voice: false,
    extend_trigger: false,
    adsr_velocity: false,
    disable_patch: false,
  });
});

test("keeps the first sixteen eligible CC lanes and reports overflow", () => {
  const { preset, skipped } = generatePreset([
    1, 2, 3, 4, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20, 21, 22, 23, 127,
  ]);
  assert.equal(preset.data[0][15].value, 22);
  assert.equal(Object.hasOwn(preset.data[0], 16), false);
  assert.deepEqual(skipped, [{ cc: 23, reason: "capacity" }, { cc: 127, reason: "capacity" }]);
});

test("selects the four Cargo4 CC types and encodes one-based MIDI channels", () => {
  for (const [mode, type] of [["stepped-bi", 18], ["stepped-uni", 19], ["smoothed-bi", 20], ["smoothed-uni", 21]]) {
    const { preset } = generatePreset([127], { mode, channel: 16 });
    assert.deepEqual(preset.data[0][0], { channel: 15, type, value: 127 });
  }
});

test("rejects invalid controller numbers, modes and MIDI channels", () => {
  for (const cc of [-1, 128, 1.5, "74", NaN, undefined]) {
    assert.throws(() => generatePreset([cc]), /CC number/);
  }
  assert.throws(() => generatePreset([74], { mode: "constructor" }), /CC mode/);
  for (const channel of [0, 17, 1.5, "3"]) {
    assert.throws(() => generatePreset([74], { channel }), /MIDI channel/);
  }
});
