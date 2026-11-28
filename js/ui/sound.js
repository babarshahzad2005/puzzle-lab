// Audio is opt-in and the context is created only from a user gesture.
export class Sound {
  constructor() { this.enabled = false; this.context = null; }
  async toggle() {
    const enabled = !this.enabled;
    try {
      if (enabled) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return false;
        this.context ||= new Audio();
        await this.context.resume();
      }
      this.enabled = enabled;
      if (enabled) this.click();
    } catch { this.enabled = false; }
    return this.enabled;
  }
  tone(frequency, offset, duration, volume, type = 'sine') {
    if (!this.enabled || this.context?.state !== 'running') return;
    const time = this.context.currentTime + offset;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * .75, time + duration);
    gain.gain.setValueAtTime(.0001, time);
    gain.gain.exponentialRampToValueAtTime(volume, time + .006);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(time);
    oscillator.stop(time + duration + .01);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }
  click() { this.tone(680, 0, .045, .025, 'triangle'); }
  solve() { [523.25, 659.25, 783.99, 1046.5].forEach((note, i) => this.tone(note, i * .095, .7, .035)); }
}
