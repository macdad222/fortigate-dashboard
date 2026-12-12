import { base64ToUint8Array, decodeAudioData, OUTPUT_SAMPLE_RATE } from '../audio-utils';

/** One capture and playback pipeline per connect, shared across setup retries. */
export class VoiceAudio {
  private input?: AudioContext;
  private output?: AudioContext;
  private stream?: MediaStream;
  private source?: MediaStreamAudioSourceNode;
  private processor?: ScriptProcessorNode;
  private playing = new Set<AudioBufferSourceNode>();
  private nextStart = 0;
  private generation = 0;
  private decoding = 0;
  private lastSpeech = 0;
  private muted = false;

  async prepare(rate: number, signal: AbortSignal) {
    const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) throw new Error('Web Audio unavailable');
    this.input = new Context({ sampleRate: rate });
    this.output = new Context({ sampleRate: OUTPUT_SAMPLE_RATE });
    // Permission prompts aren't abortable. Stop a late grant even if connect already rejected.
    const grant = navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      if (signal.aborted) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      this.setMuted(this.muted);
    });
    await Promise.race([grant, new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    })]);
    signal.throwIfAborted();
  }

  start(send: (samples: Float32Array) => void) {
    if (!this.input || !this.stream) throw new Error('Microphone unavailable');
    this.source = this.input.createMediaStreamSource(this.stream);
    this.processor = this.input.createScriptProcessor(2048, 1, 1);
    this.processor.onaudioprocess = event => {
      if (this.muted || !this.stream) return;
      const samples = event.inputBuffer.getChannelData(0);
      // Cover the round trip before server VAD/transcription reports speech.
      if (samples.some(sample => Math.abs(sample) > 0.05)) this.lastSpeech = Date.now();
      send(samples);
    };
    this.source.connect(this.processor);
    this.processor.connect(this.input.destination);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.stream?.getTracks().forEach(track => { track.enabled = !muted; });
  }

  get idle() {
    return !this.playing.size && !this.decoding && Date.now() - this.lastSpeech > 700;
  }

  async play(data: string, notify: (buffer: AudioBuffer) => void) {
    const ctx = this.output;
    if (!ctx) return;
    const generation = this.generation;
    this.decoding++;
    try {
      const buffer = await decodeAudioData(base64ToUint8Array(data), ctx);
      if (generation !== this.generation) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => this.playing.delete(source);
      this.nextStart = Math.max(ctx.currentTime, this.nextStart);
      source.start(this.nextStart);
      this.nextStart += buffer.duration;
      this.playing.add(source);
      notify(buffer);
    } finally {
      this.decoding--;
    }
  }

  flush() {
    this.generation++;
    this.playing.forEach(source => {
      try { source.stop(); } catch { /* already ended */ }
    });
    this.playing.clear();
    this.nextStart = 0;
  }

  async close() {
    this.flush();
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    if (this.processor) this.processor.onaudioprocess = null;
    this.processor?.disconnect();
    this.source?.disconnect();
    await Promise.allSettled([this.input?.close(), this.output?.close()]);
  }
}
