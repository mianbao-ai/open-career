import worklet from './capture.js?url'

export async function request(path: string, data?: object, method?: string) {
  const response = await fetch('/api/interviews' + path, {
    method: method ?? (data ? 'POST' : 'GET'),
    headers: data ? { 'Content-Type': 'application/json' } : {},
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!response.ok) {
    const detail = (await response.json().catch(() => ({}))).detail
    throw new Error(typeof detail === 'string' ? detail : '请求失败，请检查输入。')
  }
  return response.json()
}

export type Transcript = Promise<{ text: string; error?: string }>
type Events = {
  interrupt: () => void
  answer: (result: Transcript) => void
  partial: (text: string) => void
  playing: (active: boolean) => void
  error: (message: string) => void
  lost: (message: string) => void
}

// All audio and controls for a room use the same ordered connection. Recognition
// continues while assistant audio is arriving, decoding or playing.
export class Voice {
  private socket?: WebSocket
  private stream?: MediaStream
  private capture?: AudioWorkletNode
  private micMeter: AnalyserNode
  private botMeter: AnalyserNode
  private bins = new Uint8Array(256)
  private id = 0
  private utterance = 0
  private pending = new Map<number, (result: Awaited<Transcript>) => void>()
  private preRoll: Int16Array[] = []
  private quiet = 0
  private loud = 0
  private frames = 0
  private floor = 100
  private playback = 0
  private source?: AudioBufferSourceNode
  private buffers: AudioBuffer[] = []
  private decoding = Promise.resolve()
  private done = false
  private speed = 1
  private closed = false
  private muted = false
  paused = false

  constructor(
    private context: AudioContext,
    private events: Events,
  ) {
    this.micMeter = context.createAnalyser()
    this.botMeter = context.createAnalyser()
    this.micMeter.fftSize = this.botMeter.fftSize = 512
    this.botMeter.connect(context.destination)
  }

  async open(key: string) {
    const url = new URL('/api/interviews/' + key + '/live', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.socket = new WebSocket(url))
    ws.binaryType = 'arraybuffer'
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => ws.close(), 10000)
      ws.onclose = () => {
        clearTimeout(timeout)
        const message = '语音连接已断开，请重新连接。'
        reject(new Error(message))
        if (!this.closed) this.events.lost(message)
      }
      ws.onmessage = ({ data }) => {
        if (this.closed) return
        if (data instanceof ArrayBuffer) {
          this.enqueue(data)
          return
        }
        const msg = JSON.parse(data)
        if (msg.type === 'ready') {
          clearTimeout(timeout)
          resolve()
        } else if (msg.type === 'partial' && msg.id === this.utterance) {
          this.events.partial(msg.text)
        } else if (msg.type === 'final' || msg.type === 'error') {
          if (this.pending.has(msg.id)) {
            this.pending.get(msg.id)!({ text: msg.text || '', error: msg.message })
          } else if (msg.type === 'error' && (msg.id === this.playback || msg.id === this.utterance)) {
            this.stop()
            this.events.error(msg.message)
          }
        } else if (msg.type === 'done' && msg.id === this.playback) {
          this.decoding = this.decoding.then(() => {
            if (this.playback === msg.id) {
              this.done = true
              this.play()
            }
          })
        }
      }
    })
    if (this.closed) return
    await this.context.audioWorklet.addModule(worklet)
    if (this.closed) return
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    if (this.closed) {
      stream.getTracks().forEach((t) => t.stop())
      return
    }
    this.stream = stream
    stream.getAudioTracks()[0].onended = () => this.events.lost('麦克风已断开，请重新连接。')
    await this.context.resume()
    if (this.closed) return
    this.capture = new AudioWorkletNode(this.context, 'interview-capture')
    this.capture.port.onmessage = (e) => this.listen(e.data)
    this.context
      .createMediaStreamSource(stream)
      .connect(this.micMeter)
      .connect(this.capture)
      .connect(this.context.destination)
  }

  levels() {
    const meter = this.utterance ? this.micMeter : this.source ? this.botMeter : undefined
    if (!meter || this.closed) return [0, 0, 0, 0, 0]
    meter.getByteFrequencyData(this.bins)
    return [3, 8, 16, 32, 64].map((start, i) => {
      const end = [8, 16, 32, 64, 128][i]
      let peak = 0
      for (let n = start; n < end; n++) peak = Math.max(peak, this.bins[n])
      return peak / 255
    })
  }

  private listen(block: Int16Array) {
    const ws = this.socket
    if (!ws || ws.readyState !== WebSocket.OPEN || this.muted || this.paused || this.closed) return
    if (ws.bufferedAmount > 500000) return this.events.lost('语音传输延迟过高，请重新连接。')
    const rms = Math.sqrt(block.reduce((n, v) => n + v * v, 0) / block.length)
    const loud = rms > Math.max(320, this.floor * 2.8)
    if (!this.utterance) {
      if (!loud) this.floor = this.floor * 0.94 + rms * 0.06
      this.preRoll.push(block)
      if (this.preRoll.length > 9) this.preRoll.shift()
      this.loud = loud ? this.loud + 1 : 0
      if (this.loud < 3) return
      this.stop()
      this.events.interrupt()
      this.utterance = ++this.id
      ws.send(JSON.stringify({ type: 'start', id: this.utterance }))
      for (const frame of this.preRoll) ws.send(frame)
      this.preRoll = []
    } else ws.send(block)
    this.quiet = loud ? 0 : this.quiet + 1
    this.frames++
    if (this.quiet >= 23 || this.frames >= 7500) this.events.answer(this.flush()!)
  }

  flush(): Transcript | undefined {
    const id = this.utterance
    this.utterance = this.quiet = this.loud = this.frames = 0
    this.preRoll = []
    if (!id || this.socket?.readyState !== WebSocket.OPEN) return
    return new Promise((resolve) => {
      const timeout = window.setTimeout(
        () => this.pending.get(id)?.({ text: '', error: '转写超时，请重试。' }),
        45000,
      )
      this.pending.set(id, (result) => {
        clearTimeout(timeout)
        this.pending.delete(id)
        resolve(result)
      })
      this.socket!.send(JSON.stringify({ type: 'end', id }))
    })
  }

  mute(muted: boolean) {
    this.muted = muted
    this.stream?.getAudioTracks().forEach((t) => (t.enabled = !muted))
    const result = this.flush()
    if (result) this.events.answer(result)
  }

  rate(speed: number) {
    this.speed = speed
    if (this.source) this.source.playbackRate.value = speed
  }

  private enqueue(data: ArrayBuffer) {
    const id = new DataView(data).getUint32(0)
    if (id !== this.playback) return
    this.decoding = this.decoding
      .then(async () => {
        if (id !== this.playback) return
        const audio = await this.context.decodeAudioData(data.slice(4))
        if (id !== this.playback) return
        this.buffers.push(audio)
        this.play()
      })
      .catch(() => {
        if (id === this.playback) {
          this.stop()
          this.events.error('无法播放音频，请检查语音合成设置。')
        }
      })
  }

  private play() {
    if (this.source || !this.playback) return
    const audio = this.buffers.shift()
    if (!audio) {
      if (this.done) {
        this.playback = 0
        this.events.playing(false)
      }
      return
    }
    const source = (this.source = this.context.createBufferSource())
    source.buffer = audio
    source.playbackRate.value = this.speed
    source.connect(this.botMeter)
    source.onended = () => {
      if (this.source !== source) return
      this.source = undefined
      this.play()
    }
    source.start()
    this.events.playing(true)
  }

  speak(text: string) {
    if (this.utterance || this.closed || this.socket?.readyState !== WebSocket.OPEN) return
    this.stop()
    this.playback = ++this.id
    this.done = false
    this.socket.send(JSON.stringify({ type: 'speak', id: this.playback, text }))
  }

  stop() {
    if (this.playback && this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify({ type: 'stop', id: this.playback }))
    this.playback = 0
    this.buffers = []
    this.decoding = Promise.resolve()
    this.source?.stop()
    this.source = undefined
  }

  close() {
    if (this.closed) return
    this.closed = true
    this.stop()
    for (const finish of this.pending.values()) finish({ text: '', error: '语音连接已关闭。' })
    this.socket?.close()
    this.stream?.getTracks().forEach((t) => t.stop())
    if (this.capture) this.capture.port.onmessage = null
    if (this.context.state !== 'closed') void this.context.close()
  }
}
