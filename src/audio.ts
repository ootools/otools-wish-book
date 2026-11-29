/**
 * 纯 Web Audio 合成音效：插件包不额外带音频文件，离线可用。
 * 所有调用都在用户点击回调里，自动播放策略下可正常 resume；不支持时静默降级。
 */

import { ref } from "vue";
import { MAX_OPERATION_COUNT } from "./types.ts";

const SOUND_KEY = "wish-book:sound";
const initialSound = (): boolean => {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
};
export const soundEnabled = ref(initialSound());
export function setSoundEnabled(value: boolean): void {
  soundEnabled.value = value;
  if (!value) stopSounds();
  try {
    localStorage.setItem(SOUND_KEY, value ? "on" : "off");
  } catch {
    /* The in-session preference still works. */
  }
}
export const unlockAudio = (): void => {
  if (soundEnabled.value) context();
};

type Note = [
  frequency: number,
  delay: number,
  duration: number,
  gain: number,
  type?: OscillatorType,
];

let ctx: AudioContext | null = null;
const activeTones = new Map<OscillatorNode, () => void>();
const COIN_INTERVAL = 0.09;
let nextCoinAt = 0;

function stopSounds(): void {
  nextCoinAt = 0;
  for (const [osc, release] of activeTones) {
    try {
      osc.stop();
    } catch {
      /* Already ended or unavailable. */
    }
    release();
  }
}

const context = (): AudioContext | null => {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const Ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) {
      return null;
    }
    if (!ctx) {
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  } catch {
    return null;
  }
};

const tone = (
  ac: AudioContext,
  [frequency, delay, duration, gain, type = "sine"]: Note,
  startAt: number,
): void => {
  const at = startAt + delay;
  const osc = ac.createOscillator();
  let amp: GainNode | undefined;
  const release = (): void => {
    activeTones.delete(osc);
    osc.onended = null;
    try {
      osc.disconnect();
    } catch {
      /* Audio device may have disappeared. */
    }
    try {
      amp?.disconnect();
    } catch {
      /* Audio device may have disappeared. */
    }
  };
  try {
    amp = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, at);
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp).connect(ac.destination);
    osc.onended = release;
    activeTones.set(osc, release);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  } catch (error) {
    try {
      osc.stop();
    } catch {
      /* It may not have started. */
    }
    release();
    throw error;
  }
};

const play = (notes: Note[]): void => {
  if (!soundEnabled.value) return;
  const ac = context();
  if (!ac) return;
  try {
    const startAt = ac.currentTime;
    notes.forEach((note) => tone(ac, note, startAt));
  } catch {
    // 音效不影响主流程。
  }
};

/** 每颗已到账的星星一个上扬金币短音；用音频时钟排程，连续奖励顺接。 */
export function playStick(count = 1): void {
  if (
    !soundEnabled.value ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_OPERATION_COUNT
  )
    return;
  const ac = context();
  if (!ac) return;
  try {
    const startAt = Math.max(ac.currentTime, nextCoinAt);
    const interval = Math.max(0.03, Math.min(COIN_INTERVAL, 6 / count));
    for (let i = 0; i < count; i++) {
      const at = startAt + i * interval;
      tone(ac, [1046.5, 0, 0.045, 0.065], at);
      tone(ac, [1568, 0.025, 0.065, 0.04], at);
    }
    nextCoinAt = startAt + count * interval;
  } catch {
    // 合成、设备和播放错误不能影响已经提交的奖励。
  }
}

/** 扣除：低沉下滑音。 */
export const playDeduct = (): void =>
  play([
    [392, 0, 0.14, 0.07, "triangle"],
    [262, 0.07, 0.2, 0.05, "triangle"],
  ]);

/** 兑换成功：三音上行和弦。 */
export const playRedeem = (): void =>
  play([
    [523, 0, 0.12, 0.07],
    [659, 0.09, 0.12, 0.06],
    [784, 0.18, 0.26, 0.07],
  ]);

/** 翻页 / 加页：短促轻响。 */
export const playFlip = (): void => play([[220, 0, 0.055, 0.03, "triangle"]]);

/** 确认删除孩子：低音收尾。 */
export const playDelete = (): void =>
  play([
    [196, 0, 0.16, 0.06, "triangle"],
    [147, 0.12, 0.24, 0.05, "triangle"],
  ]);
