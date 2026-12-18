import worklet from './capture.js?url'

export async function request(path: string, data?: object, method?: string) {
  const raw = data instanceof Blob
  const response = await fetch('/api/interviews' + path, {
    method: method ?? (data ? 'POST' : 'GET'),
    headers: data && !raw ? { 'Content-Type': 'application/json' } : {},
    body: raw ? data : JSON.stringify(data),
  })
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))).detail
    throw new Error(typeof detail === 'string' ? detail : '请求失败，请检查输入。')
  }
  return path === '/speech' ? response.arrayBuffer() : response.json()
}

export class Voice {
  private context = new AudioContext({ sampleRate: 16000 })
  private stream?: MediaStream
  private capture?: AudioWorkletNode
  private source?: AudioBufferSourceNode
  private blocks: Int16Array[] = []
  private generation = 0
  private loud = 0
  private quiet = 0
  private floor = 100
  private active = false
  private closed = false

  constructor(
    private interrupt: () => void,
    private send: (pcm: Blob) => void,
  ) {}

  async open() {
    await this.context.resume()
    await this.context.audioWorklet.addModule(worklet)
    if (this.closed) return
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    if (this.closed) {
      this.close()
      return
    }
    this.capture = new AudioWorkletNode(this.context, 'interview-capture')
    this.capture.port.onmessage = (e) => this.listen(e.data)
    this.context
      .createMediaStreamSource(this.stream)
      .connect(this.capture)
      .connect(this.context.destination)
  }

  private listen(block: Int16Array) {
    const rms = Math.sqrt(block.reduce((n, x) => n + x * x, 0) / block.length)
    const loud = rms > Math.max(320, this.floor * 2.8)
    this.blocks.push(block)
    if (!this.active) {
      if (!loud) this.floor = this.floor * 0.94 + 0.06 * rms
      this.loud = loud ? this.loud + 1 : 0
      if (this.blocks.length > 9) this.blocks.shift()
      if (this.loud < 3) return
      this.active = true
      this.stop()
      this.interrupt()
    }
    this.quiet = loud ? 0 : this.quiet + 1
    if (this.quiet >= 26 || this.blocks.length >= 7500) {
      const clip = this.flush()
      if (clip) this.send(clip)
    }
  }

  flush() {
    const clip = this.active ? new Blob(this.blocks.map((b) => b.buffer as ArrayBuffer)) : null
    this.blocks = []
    this.loud = this.quiet = 0
    this.active = false
    return clip
  }

  async speak(text: string) {
    this.stop()
    const generation = this.generation
    const bytes = await request('/speech', { text })
    if (generation !== this.generation) return
    const buffer = await this.context.decodeAudioData(bytes)
    if (generation !== this.generation) return
    this.source = this.context.createBufferSource()
    this.source.buffer = buffer
    this.source.connect(this.context.destination)
    this.source.start()
  }

  stop() {
    this.generation++
    this.source?.stop()
    this.source = undefined
  }

  close() {
    this.closed = true
    this.stop()
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.capture) this.capture.port.onmessage = null
    this.capture?.disconnect()
    if (this.context.state !== 'closed') void this.context.close()
  }
}
