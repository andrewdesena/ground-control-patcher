/* Single-preset write captured from the Cargo4 v4 editor. */
(function (root) {
  "use strict";
  const writeFlags = [
    "host-loopback", "route-host-dev", "route-dev-host", "keep_voice",
    "extend_trigger", "adsr_velocity", "disable_patch",
  ];
  const isDataByte = value => Number.isInteger(value) && value >= 0 && value <= 0x7f;

  function encodePreset(preset) {
    const bytes = [0xf0, 0x00, 0x01, 0x12, 0x35, 0x00];
    for (let i = 0; i < 16; i++) {
      const { channel, type, value } = preset?.[i] ?? {};
      // The generator's disabled rows have no value; the wire still needs a byte.
      const wireValue = type === 0 && value === null ? 0 : value;
      if (!(channel === 100 || (isDataByte(channel) && channel <= 15)) ||
        !isDataByte(type) || !isDataByte(wireValue)) {
        throw new Error(`Invalid Cargo4 preset: check the mapping for CV output ${i + 1}.`);
      }
      bytes.push(channel, type, wireValue);
    }
    bytes.push(writeFlags.reduce((mask, flag, bit) => preset[flag] ? mask | (1 << bit) : mask, 0), 0xf7);
    return Uint8Array.from(bytes);
  }

  async function transferPreset(preset, nav = root.navigator) {
    const bytes = encodePreset(preset);
    if (typeof nav?.requestMIDIAccess !== "function") {
      throw new Error("Web MIDI is unavailable. Use a Web MIDI browser such as Chrome or Edge over HTTPS.");
    }
    const permissionMessage = "Allow MIDI SysEx access in this site's browser permissions, then retry.";
    let access;
    try {
      access = await nav.requestMIDIAccess({ sysex: true });
    } catch (cause) {
      if (["NotAllowedError", "SecurityError"].includes(cause?.name)) {
        throw new Error(permissionMessage, { cause });
      }
      throw new Error("Transfer failed. The browser could not access MIDI devices.", { cause });
    }
    if (!access.sysexEnabled) throw new Error(permissionMessage);
    const ports = [...access.outputs.values()].filter(output =>
      output.state === "connected" && /\bShuttle Control\b/i.test(output.name));
    if (!ports.length) throw new Error("Shuttle Control not found. Connect its USB device port and try again.");
    if (ports.length > 1) throw new Error("Multiple Shuttle Control outputs found. Connect only the intended module and retry.");
    const [port] = ports;
    try {
      await port.open();
      if (port.state !== "connected") throw new Error("MIDI output disconnected");
      port.send(bytes);
      // send() queues the message. Closing the port here can clear its queue.
    } catch (cause) {
      throw new Error("Transfer failed. Check the USB connection and close other MIDI editors, then retry.", { cause });
    }
  }

  const api = { transferPreset };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GCShuttleMIDI = api;
})(globalThis);
