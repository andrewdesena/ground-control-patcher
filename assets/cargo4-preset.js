/* Shuttle Control Cargo4 editor-model export (not a MIDI/SysEx file). */
(function (root) {
  "use strict";

  const OUTPUT_COUNT = 16;
  const OMNI = 100;
  // Type IDs are the values from the official Cargo4 editor's CC menu.
  const TYPES = {
    "stepped-uni": 19,
    "stepped-bi": 18,
    "smoothed-uni": 21,
    "smoothed-bi": 20,
  };
  // Shuttle Control MIDI implementation chart and Cargo4 controls legend.
  const RESERVED_CC = new Set([5, 6, 11, 12, 13, 14, 28, 29, 35, 48, 49, 50, 64, 72, 73]);

  // Lanes are ordered MIDI controller numbers, not their per-step values.
  function generatePreset(lanes, { mode = "stepped-uni", channel = "omni" } = {}) {
    if (!Object.hasOwn(TYPES, mode)) throw new RangeError("Unknown Cargo4 CC mode.");
    if (channel !== "omni" && (!Number.isInteger(channel) || channel < 1 || channel > 16))
      throw new RangeError("MIDI channel must be Omni or an integer from 1 to 16.");
    const midiChannel = channel === "omni" ? OMNI : channel - 1;
    const rows = {}, skipped = [];
    let output = 0;
    for (const cc of lanes) {
      if (!Number.isInteger(cc) || cc < 0 || cc > 127)
        throw new RangeError("CC number must be an integer from 0 to 127.");
      if (cc === 0 || RESERVED_CC.has(cc)) {
        skipped.push({ cc, reason: cc === 0 ? "wildcard" : "reserved" });
        continue;
      }
      if (output === OUTPUT_COUNT) {
        skipped.push({ cc, reason: "capacity" });
        continue;
      }
      rows[output++] = { channel: midiChannel, type: TYPES[mode], value: cc };
    }
    for (; output < OUTPUT_COUNT; output++) {
      rows[output] = { channel: OMNI, type: 0, value: null };
    }
    Object.assign(rows, {
      "host-loopback": false,
      "route-host-dev": false,
      "route-dev-host": false,
      keep_voice: false,
      extend_trigger: false,
      adsr_velocity: false,
      disable_patch: false,
    });
    return { preset: { page: 0, data: [rows] }, skipped };
  }

  const api = { generatePreset };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.GCCargo4Preset = api;
})(globalThis);
