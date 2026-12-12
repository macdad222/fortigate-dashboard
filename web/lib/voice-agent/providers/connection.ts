import type { FunctionCall, IVoiceAgent, VoiceAgentCallbacks, VoiceAgentConfig, VoiceProvider } from '../base-types';
import { VoiceAudio } from './audio';
import { VOICE_MODELS } from './models';

export interface VoiceProtocol<Message> {
  socket(token: string): WebSocket;
  setup: object;
  ready(message: Message): boolean;
  receive(message: Message): void;
  input(samples: Float32Array): object;
  announce(text: string): void;
  cancel?(): void;
  greet?(): void;
}

type ProtocolFactory<Message> = (session: VoiceSession, config: VoiceAgentConfig, model: string) => VoiceProtocol<Message>;

class SessionDenied extends Error {}

async function credential(provider: VoiceProvider, model: string, signal: AbortSignal): Promise<string> {
  const response = await fetch('/api/voice/session', {
    method: 'POST', cache: 'no-store', credentials: 'same-origin', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, model }), signal,
  });
  if (response.status === 401) throw new SessionDenied('Sign in to use voice.');
  if (response.status >= 400 && response.status < 500) throw new SessionDenied('Voice session not available.');
  if (!response.ok) throw new Error('Session request failed');
  const result = await response.json();
  if (result.provider !== provider || result.model !== model || typeof result.token !== 'string' || !result.token) {
    throw new Error('Invalid voice session');
  }
  return result.token;
}

/** A session is never reused after cancellation. All async work captures this instance. */
export class VoiceSession {
  readonly audio = new VoiceAudio();
  readonly lifetime = new AbortController();
  private socket?: WebSocket;
  private protocol?: Pick<VoiceProtocol<unknown>, 'announce' | 'cancel'>;
  private ready = false;
  private closing?: Promise<void>;
  private tools = new Set<FunctionCall>();
  private suppressed = false;
  inputText = '';
  outputText = '';
  responding = false;
  listening = false;
  model = '';

  constructor(private callbacks: VoiceAgentCallbacks) {}

  async open<Message>(
    provider: VoiceProvider, config: VoiceAgentConfig, factory: ProtocolFactory<Message>,
  ) {
    const models = VOICE_MODELS[provider];
    const start = config.model ? models.indexOf(config.model) : 0;
    if (start < 0) throw new Error('Unsupported voice model.');
    const { signal } = this.lifetime;
    try {
      await this.audio.prepare(provider === 'gemini' ? 16000 : 24000, signal);
    } catch {
      throw new Error('Microphone unavailable. Check microphone permissions and HTTPS.');
    }
    for (const model of models.slice(start)) {
      signal.throwIfAborted();
      try {
        const timeout = AbortSignal.timeout(12_000);
        const attempt = AbortSignal.any([signal, timeout]);
        const token = await credential(provider, model, attempt);
        attempt.throwIfAborted();
        this.model = model;
        const protocol = factory(this, config, model);
        await this.handshake(protocol, token, attempt);
        signal.throwIfAborted();
        return;
      } catch (error) {
        this.dropSocket();
        if (error instanceof SessionDenied) throw error;
        if (this.ready || signal.aborted) break;
      }
    }
    throw new Error(`Voice setup failed for ${provider}.`);
  }

  private handshake<Message>(protocol: VoiceProtocol<Message>, token: string, signal: AbortSignal) {
    const socket = this.socket = protocol.socket(token);
    socket.binaryType = 'arraybuffer';
    return new Promise<void>((resolve, reject) => {
      const fail = (closed = false) => {
        if (socket !== this.socket) return;
        if (!this.ready) {
          signal.removeEventListener('abort', abort);
          this.dropSocket();
          reject(new Error('Voice setup failed'));
        } else {
          this.end(closed);
        }
      };
      const abort = () => fail();
      signal.addEventListener('abort', abort, { once: true });
      socket.onerror = () => fail();
      socket.onclose = () => fail(true);
      socket.onopen = () => {
        if (socket !== this.socket) return;
        try { this.send(protocol.setup); } catch { fail(); }
      };
      socket.onmessage = event => {
        if (socket !== this.socket) return;
        try {
          const raw = typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data);
          const message = JSON.parse(raw);
          if (message.error || message.type === 'error') return fail();
          if (this.ready) return protocol.receive(message);
          if (!protocol.ready(message)) return;
          signal.removeEventListener('abort', abort);
          this.protocol = protocol;
          this.ready = true;
          this.audio.start(samples => {
            if (socket !== this.socket) return;
            try { this.send(protocol.input(samples)); } catch { fail(); }
          });
          protocol.greet?.();
          this.callbacks.onOpen();
          resolve();
        } catch {
          fail();
          reject(new Error('Voice setup failed'));
        }
      };
    });
  }

  send(event: object) {
    if (this.socket?.readyState !== WebSocket.OPEN) throw new Error('Voice socket closed');
    this.socket.send(JSON.stringify(event));
  }

  get idle() {
    return this.ready && !this.listening && !this.responding && !this.tools.size && this.audio.idle;
  }

  announce(text: string) {
    if (!text.trim() || !this.idle || !this.protocol) return false;
    this.responding = true;
    try {
      this.protocol.announce(text.trim());
      return true;
    } catch {
      this.end(false);
      return false;
    }
  }

  play(data: string) {
    if (this.suppressed) return;
    this.responding = true;
    void this.audio.play(data, this.callbacks.onAudioData).catch(() => this.end(false));
  }

  stopSpeaking(cancel = true) {
    this.audio.flush();
    this.outputText = '';
    this.tools.clear();
    this.callbacks.onInterrupted?.();
    if (this.responding && !this.suppressed) {
      this.suppressed = true;
      if (cancel) {
        try { this.protocol?.cancel?.(); } catch { this.end(false); }
      }
    }
  }

  finishTurn(keepListening = false) {
    const output = this.suppressed ? '' : this.outputText;
    if (this.inputText || output) this.callbacks.onTranscription?.(this.inputText, output);
    this.inputText = this.outputText = '';
    this.suppressed = this.responding = false;
    this.listening = keepListening;
  }

  cancelTools(ids: string[]) {
    this.tools.forEach(call => {
      if (call.id && ids.includes(call.id)) this.tools.delete(call);
    });
  }

  get toolsPending() { return this.tools.size > 0; }

  async tool(call: FunctionCall, reply: (result: Record<string, unknown>) => void) {
    if (this.suppressed) return;
    this.tools.add(call);
    let result: Record<string, unknown>;
    try {
      result = await this.callbacks.onToolCall?.(call) ?? { error: 'Tool unavailable' };
    } catch {
      result = { error: 'Tool request failed' };
    }
    if (!this.tools.delete(call) || !this.ready) return;
    try {
      reply(result);
      this.callbacks.onToolResult?.(call, result);
    } catch { this.end(false); }
  }

  private dropSocket() {
    const socket = this.socket;
    this.socket = undefined;
    if (!socket) return;
    socket.onmessage = socket.onopen = socket.onclose = socket.onerror = null;
    socket.close();
  }

  private end(closed: boolean) {
    if (this.lifetime.signal.aborted) return;
    void this.close();
    if (closed) this.callbacks.onClose();
    else this.callbacks.onError(new Error('Voice session interrupted.'));
  }

  close() {
    if (this.closing) return this.closing;
    this.lifetime.abort();
    this.ready = false;
    this.protocol = undefined;
    this.inputText = this.outputText = '';
    this.tools.clear();
    this.dropSocket();
    this.closing = this.audio.close();
    return this.closing;
  }
}

export class ProviderAgent<Message> implements IVoiceAgent {
  private session?: VoiceSession;
  constructor(readonly provider: VoiceProvider, private factory: ProtocolFactory<Message>) {}

  async connect(config: VoiceAgentConfig, callbacks: VoiceAgentCallbacks) {
    void this.session?.close();
    const session = this.session = new VoiceSession(callbacks);
    try {
      await session.open(this.provider, config, this.factory);
    } catch (error) {
      const cancelled = session.lifetime.signal.aborted;
      await session.close();
      if (cancelled) throw new DOMException('Voice connection cancelled.', 'AbortError');
      throw error;
    }
  }

  getActiveModel() { return this.session?.model || VOICE_MODELS[this.provider][0]; }
  setMuted(muted: boolean) { this.session?.audio.setMuted(muted); }
  stopSpeaking() { this.session?.stopSpeaking(); }
  isIdle() { return this.session?.idle ?? false; }
  announce(text: string) { return this.session?.announce(text) ?? false; }
  async disconnect() {
    const session = this.session;
    await session?.close();
    if (this.session === session) this.session = undefined;
  }
}
