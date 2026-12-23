const { test } = require("node:test");
const assert = require("node:assert/strict");
const { transferPreset } = require("../../assets/shuttle-midi.js");

// BeatStep Pro factory preset, captured from Cargo4's single-write handler.
const rows = [
  [0, 1, 0], [0, 1, 0], [1, 1, 0], [9, 9, 37],
  [9, 9, 38], [9, 9, 39], [9, 9, 40], [9, 9, 41],
  [0, 5, 0], [0, 5, 0], [1, 5, 0], [100, 36, 14],
  [100, 36, 7], [9, 9, 44], [9, 9, 42], [9, 9, 43],
];
const preset = {
  ...rows.map(([channel, type, value]) => ({ channel, type, value })),
  "route-host-dev": true,
  extend_trigger: true,
  disable_patch: true,
};
const captured = Buffer.from((`
  F0 00 01 12 35 00
  00 01 00 00 01 00 01 01 00 09 09 25
  09 09 26 09 09 27 09 09 28 09 09 29
  00 05 00 00 05 00 01 05 00 64 24 0E
  64 24 07 09 09 2C 09 09 2A 09 09 2B
  52 F7
`).replace(/\s/g, ""), "hex");

function shuttle(overrides = {}) {
  return { name: "Endorphin.es Shuttle Control", state: "connected", async open() {}, send() {}, ...overrides };
}

function midi(...ports) {
  return { async requestMIDIAccess() {
    return { sysexEnabled: true, outputs: new Map(ports.map((port, i) => [i, port])) };
  } };
}

test("a single-preset transfer sends the captured Cargo4 bytes to Shuttle Control only", async () => {
  const sent = [];
  let opened = false;
  const nav = midi(
    shuttle({ name: "Other MIDI device", send: () => assert.fail("wrong MIDI device") }),
    shuttle({ async open() { opened = true; }, send(bytes) {
      assert.ok(opened);
      sent.push(Buffer.from(bytes));
    } }),
  );
  const request = nav.requestMIDIAccess;
  nav.requestMIDIAccess = function (options) {
    assert.equal(this, nav);
    assert.deepEqual(options, { sysex: true });
    return request();
  };
  await transferPreset(preset, nav);
  assert.deepEqual(sent, [captured]);
});

test("disabled CV rows encode their unset value as zero; the unsupported bit stays clear", async () => {
  const disabled = Object.fromEntries(Array.from({ length: 16 }, (_, i) => [
    i, { channel: 100, type: 0, value: null },
  ]));
  disabled["ten-ms-triggers"] = true;
  let sent;
  await transferPreset(disabled, midi(shuttle({ send: bytes => { sent = [...bytes]; } })));
  assert.deepEqual(sent, [0xf0, 0, 1, 0x12, 0x35, 0, ...Array(16).fill([100, 0, 0]).flat(), 0, 0xf7]);
});

test("a missing Shuttle Control gives connection instructions and doesn't touch other ports", async () => {
  const nav = midi(
    shuttle({ name: "Keyboard", open: () => assert.fail("wrong device") }),
    shuttle({ state: "disconnected", open: () => assert.fail("disconnected device") }),
  );
  await assert.rejects(transferPreset(preset, nav), /Shuttle Control not found.*USB/);
});

test("two matching outputs are ambiguous; neither is opened or written", async () => {
  const port = shuttle({ open: () => assert.fail("ambiguous device") });
  await assert.rejects(transferPreset(preset, midi(port, port)), /Multiple Shuttle Control outputs/);
});

test("open and send failures give transfer recovery instructions", async () => {
  const failure = new Error("OS MIDI error");
  for (const override of [
    { async open() { throw failure; }, send: () => assert.fail("open failed") },
    { send() { throw failure; } },
  ]) {
    await assert.rejects(transferPreset(preset, midi(shuttle(override))), {
      message: /Transfer failed.*USB/,
      cause: failure,
    });
  }
});

test("a disconnect during open isn't reported as a transfer", async () => {
  const port = shuttle({ async open() { this.state = "disconnected"; }, send: () => assert.fail("disconnected") });
  await assert.rejects(transferPreset(preset, midi(port)), /Transfer failed.*USB/);
});

test("a browser without Web MIDI gets a support message", async () => {
  await assert.rejects(transferPreset(preset, {}), /Web MIDI.*HTTPS/);
});

test("denied SysEx access gives permission instructions without opening any port", async () => {
  const nav = { async requestMIDIAccess() { throw new DOMException("denied", "NotAllowedError"); } };
  await assert.rejects(transferPreset(preset, nav), /Allow MIDI SysEx access/);
  await assert.rejects(transferPreset(preset, { async requestMIDIAccess() {
    return { sysexEnabled: false };
  } }), /Allow MIDI SysEx access/);
});

test("malformed preset rows fail validation before requesting hardware access", async () => {
  const nav = { requestMIDIAccess: () => assert.fail("invalid preset must not reach Web MIDI") };
  for (const bad of [null, { ...preset, 0: null }, { ...preset, 2: { ...preset[2], channel: 16 } },
    { ...preset, 13: { ...preset[13], value: 247 } }, { ...preset, 15: { ...preset[15], type: 1.2 } }]) {
    await assert.rejects(transferPreset(bad, nav), /Invalid Cargo4 preset/);
  }
});
