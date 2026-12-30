/**
 * Hands over the sound of the microphone exactly as it is (see
 * components/VoiceButton.tsx). It runs next to the page, as an AudioWorklet, so a
 * busy page never makes holes in a voice message.
 */
class VoiceRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(2048);
    this.n = 0;
    this.over = false;
    // Any message from the page: give the last samples, then stop.
    this.port.onmessage = () => {
      this.flush();
      this.port.postMessage(null);
      this.over = true;
    };
  }
  flush() {
    if (this.n) this.port.postMessage(this.buf.slice(0, this.n));
    this.n = 0;
  }
  process([input]) {
    if (this.over) return false;
    const channels = input.length;
    if (channels) {
      for (let i = 0; i < input[0].length; i++) {
        let s = 0;
        for (let c = 0; c < channels; c++) s += input[c][i];
        this.buf[this.n++] = s / channels;
        if (this.n === this.buf.length) this.flush();
      }
    }
    return true;
  }
}
registerProcessor("voice-recorder", VoiceRecorder);
