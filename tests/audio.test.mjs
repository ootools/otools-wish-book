import test from "node:test";
import assert from "node:assert/strict";
import {
  setSoundEnabled,
  playStick,
  playDeduct,
  unlockAudio,
} from "../src/audio.ts";
import { speakTotal, totalSpeech } from "../src/speech.ts";
import { createAudioProbe } from "./helpers/audio-context.mjs";
const probe = createAudioProbe();
function resetAudio() {
  globalThis.window = { AudioContext: probe.AudioContext };
  setSoundEnabled(false);
  probe.nodes.length = 0;
  probe.setTime(10);
  probe.setBroken(false);
  setSoundEnabled(true);
}
test("one coin chime per star, evenly spaced from single stars through 999-star batches", () => {
  for (const count of [1, 3, 5, 32, 70, 999]) {
    resetAudio();
    playStick(count);
    assert.equal(
      probe.nodes.length,
      count * 2,
      "each coin has two ascending notes",
    );
    const starts = probe.nodes
      .filter((_, i) => i % 2 === 0)
      .map((n) => n.starts[0]);
    assert.equal(starts[0], 10);
    for (let i = 1; i < starts.length; i++) {
      const interval = starts[i] - starts[i - 1];
      assert.ok(
        interval >= 0.029 && interval <= 0.15,
        "separate but continuous coin rhythm",
      );
      assert.ok(Math.abs(interval - (starts[1] - starts[0])) < 1e-8);
    }
    for (let i = 0; i < probe.nodes.length; i += 2) {
      assert.ok(probe.nodes[i + 1].hz > probe.nodes[i].hz);
      assert.ok(probe.nodes[i + 1].starts[0] > probe.nodes[i].starts[0]);
    }
    assert.ok(
      probe.nodes.at(-1).stops[0] - 10 < (count <= 32 ? 4 : 31),
      "full page should finish promptly",
    );
  }
});
test("consecutive rewards join the same coin sequence instead of overlapping", () => {
  resetAudio();
  playStick(3);
  playStick(2);
  const starts = probe.nodes
    .filter((_, i) => i % 2 === 0)
    .map((n) => n.starts[0]);
  assert.equal(starts.length, 5);
  assert.ok(starts.every((at, i) => i === 0 || at > starts[i - 1]));
  assert.ok(Math.abs(starts[3] - starts[2] - (starts[1] - starts[0])) < 1e-8);
});
test("invalid counts and muted rewards schedule no sounds", () => {
  resetAudio();
  for (const count of [0, -1, 1.5, NaN, Infinity, 1000]) playStick(count);
  assert.equal(probe.nodes.length, 0);
  setSoundEnabled(false);
  playStick(5);
  playDeduct();
  assert.equal(probe.nodes.length, 0);
});
test("muting cancels every queued note and clears the sequence for the next reward", () => {
  resetAudio();
  playStick(5);
  const queued = [...probe.nodes];
  setSoundEnabled(false);
  assert.ok(queued.every((n) => n.stops.length === 2 && n.disconnected));
  setSoundEnabled(true);
  playStick(1);
  assert.equal(probe.nodes.at(-2).starts[0], 10);
  for (const node of probe.nodes) node.onended?.();
  const stopCounts = probe.nodes.map((n) => n.stops.length);
  setSoundEnabled(false);
  assert.deepEqual(
    probe.nodes.map((n) => n.stops.length),
    stopCounts,
    "finished nodes are released",
  );
});
test("deduction stays one downward cue and audio failures never escape", () => {
  resetAudio();
  unlockAudio();
  playDeduct();
  assert.equal(probe.nodes.length, 2);
  assert.ok(probe.nodes[1].hz < probe.nodes[0].hz);
  probe.setBroken(true);
  assert.doesNotThrow(() => playStick(3));
  probe.setBroken(false);
});
test("total speech uses local Chinese voice, cancels previous speech and degrades gracefully", () => {
  assert.equal(
    totalSpeech("子涵", 42),
    "子涵，你的星星总数当前为42颗，加油，你是最棒的！",
  );
  let spoken,
    cancelled = 0;
  globalThis.window = {
    SpeechSynthesisUtterance: class {
      constructor(text) {
        this.text = text;
      }
    },
    speechSynthesis: {
      getVoices: () => [{ lang: "zh-CN", localService: true }],
      cancel() {
        cancelled++;
      },
      speak(u) {
        spoken = u;
      },
    },
  };
  assert.equal(speakTotal("子涵", 42), true);
  assert.equal(cancelled, 1);
  assert.equal(spoken.voice.localService, true);
  assert.equal(spoken.lang, "zh-CN");
  window.speechSynthesis.getVoices = () => [
    { lang: "zh-CN", localService: false },
  ];
  assert.equal(speakTotal("a", 1), false);
});
