// The AudioContext resamples the microphone to mono 16 kHz before this node.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.block = new Int16Array(640)
    this.pos = 0
  }
  process([channels]) {
    for (const v of channels[0] || []) {
      this.block[this.pos++] = Math.max(-32768, Math.min(32767, v * 32768))
      if (this.pos === this.block.length) {
        this.port.postMessage(this.block)
        this.pos = 0
      }
    }
    return true
  }
}
registerProcessor('interview-capture', Capture)
