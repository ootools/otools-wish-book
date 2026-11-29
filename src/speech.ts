export const totalSpeech = (name: string, count: number): string =>
  `${name}，你的星星总数当前为${count}颗，加油，你是最棒的！`;
export function speakTotal(name: string, count: number): boolean {
  try {
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) return false;
    const voice = synth
      .getVoices()
      .find((v) => v.localService && /^zh(-|_)/i.test(v.lang));
    // Require an installed Chinese voice: never silently send child data to an online voice.
    if (!voice) return false;
    synth.cancel();
    const utterance = new window.SpeechSynthesisUtterance(
      totalSpeech(name, count),
    );
    utterance.voice = voice;
    utterance.lang = "zh-CN";
    utterance.rate = 0.95;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
