import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { POST } from '../app/api/voice/session/route';
import type { AppSettings } from '../lib/settings';
import type { VoiceAgentCallbacks } from '../lib/voice-agent/base-types';
import { createVoiceAgent } from '../lib/voice-agent/providers';
import { VOICE_MODELS } from '../lib/voice-agent/providers/models';
import { resolveVoice } from '../lib/voice-agent/providers/voices';
import { clientVoiceSettings, issueVoiceToken } from '../lib/voice-agent/providers/session.server';

function replace(t: TestContext, name: string, value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true });
  t.after(() => {
    if (old) Object.defineProperty(globalThis, name, old);
    else Reflect.deleteProperty(globalThis, name);
  });
}

test('flags only; no session cookie means no credential or upstream call', async t => {
  const settings = {
    geminiApiKey: 'fixture-a', grokApiKey: 'fixture-b', openaiApiKey: 'fixture-c',
    voiceProvider: 'grok', voiceVoice: 'Sal', enableVoiceAgent: true,
  } as AppSettings;
  assert.deepEqual(clientVoiceSettings(settings), {
    configured: { gemini: true, grok: true, openai: true },
    voiceProvider: 'grok', voiceVoice: 'sal', enableVoiceAgent: true,
  });
  const fetch = t.mock.fn();
  replace(t, 'fetch', fetch);
  const denied = await POST(new Request('https://example.invalid/api/voice/session', { method: 'POST' }));
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get('cache-control')!, /no-store/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('minting uses single-use Gemini Live constraints and short-lived realtime secrets; no echo', async t => {
  const calls: { url: string; body: any }[] = [];
  const key = 'server-fixture';
  let value = 'temporary';
  replace(t, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init.body)) });
    return Response.json({ name: 'auth_tokens/temporary', value, other: key });
  });
  const signal = new AbortController().signal;
  const gemini = VOICE_MODELS.gemini[0];
  assert.equal(await issueVoiceToken('gemini', gemini, key, signal), 'auth_tokens/temporary');
  assert.match(calls[0].url, /v1alpha\/auth_tokens/);
  assert.equal(calls[0].body.uses, 1);
  assert.equal(calls[0].body.bidiGenerateContentSetup.model, `models/${gemini}`);
  assert.ok(Date.parse(calls[0].body.newSessionExpireTime) <= Date.now() + 60_000);
  for (const provider of ['openai', 'grok'] as const) {
    assert.equal(await issueVoiceToken(provider, VOICE_MODELS[provider][0], key, signal), value);
    assert.equal(calls.at(-1)?.body.expires_after.seconds, 60);
  }
  assert.equal(calls[1].url, 'https://api.openai.com/v1/realtime/client_secrets');
  assert.equal(calls[1].body.session.model, VOICE_MODELS.openai[0]);
  assert.equal(calls[2].url, 'https://api.x.ai/v1/realtime/client_secrets');
  value = key;
  await assert.rejects(issueVoiceToken('grok', VOICE_MODELS.grok[0], key, signal), /Invalid voice credential/);
});

function browser(t: TestContext, status = 200) {
  const sockets: Socket[] = [];
  class Socket {
    static OPEN = 1;
    readyState = 0;
    onopen?: () => void;
    onclose?: () => void;
    onmessage?: (event: { data: string }) => void;
    sent: any[] = [];
    constructor(readonly url: string, readonly protocols: string[]) { sockets.push(this); }
    send(event: string) { this.sent.push(JSON.parse(event)); }
    open() { this.readyState = 1; this.onopen?.(); }
    message(event: object) { this.onmessage?.({ data: JSON.stringify(event) }); }
    close() { this.readyState = 3; this.onclose?.(); }
  }
  const track = { enabled: true, stop: t.mock.fn() };
  const stream = { getTracks: () => [track] };
  const mediaDevices = { getUserMedia: async () => stream };
  const node = { connect() {}, disconnect() {} };
  const processor = { ...node, onaudioprocess: null as ((event: object) => void) | null };
  const stop = t.mock.fn();
  const close = t.mock.fn();
  class Context {
    destination = node;
    currentTime = 0;
    createMediaStreamSource() { return node; }
    createScriptProcessor() { return processor; }
    createBuffer() { return { duration: 0.1, getChannelData: () => new Float32Array(1) }; }
    createBufferSource() { return { ...node, start() {}, stop }; }
    close = close;
  }
  const events: string[] = [];
  const callbacks: VoiceAgentCallbacks = {
    onOpen: () => events.push('open'),
    onClose: () => events.push('close'),
    onError: error => events.push(error.message),
    onAudioData: () => events.push('audio'),
  };
  const requests: string[] = [];
  replace(t, 'window', { AudioContext: Context });
  replace(t, 'navigator', { mediaDevices });
  replace(t, 'WebSocket', Socket);
  replace(t, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, '/api/voice/session');
    const body = JSON.parse(String(init.body));
    requests.push(body.model);
    if (status !== 200) return Response.json({ error: 'private text' }, { status });
    const prefix = body.provider === 'gemini' ? 'auth_tokens/' : '';
    return Response.json({ ...body, token: `${prefix}temporary-${requests.length}` });
  });
  return { sockets, track, stream, mediaDevices, processor, stop, close, events, callbacks, requests };
}

const config = { systemInstruction: 'Read only.' };

test('provider changes resolve legacy names and never send a different provider’s voice', () => {
  const saved = { voiceProvider: 'grok', voiceVoice: 'Charon', enableVoiceAgent: true,
    geminiApiKey: '', openaiApiKey: '', grokApiKey: '' } as AppSettings;
  assert.equal(clientVoiceSettings(saved).voiceVoice, 'leo');
  assert.equal(saved.voiceVoice, 'Charon');
  assert.equal(resolveVoice('grok', 'Puck'), 'rex');
  assert.equal(resolveVoice('grok', ' ARA '), 'ara');
  assert.equal(resolveVoice('grok', 'unknown'), 'sal');
  assert.equal(resolveVoice('gemini', 'Charon'), 'Charon');
  assert.equal(resolveVoice('gemini', 'leo'), 'Kore');
  assert.equal(resolveVoice('openai', 'Charon'), 'alloy');
});

test('Grok requests Voice 3.0 with Leo for legacy Charon and accepts the documented model alias', async t => {
  const { callbacks, events, sockets, requests } = browser(t);
  const agent = createVoiceAgent('grok');
  const connecting = agent.connect({ ...config, voiceName: 'Charon' }, callbacks);
  await tick();
  const socket = sockets[0];
  assert.deepEqual(requests, ['grok-voice-3.0']);
  assert.equal(socket.url, 'wss://api.x.ai/v1/realtime?model=grok-voice-3.0');
  socket.open();
  assert.equal(socket.sent[0].session.voice, 'leo');
  socket.message({ type: 'session.created', session: { model: 'grok-voice-3.0' } });
  assert.deepEqual(events, []);
  socket.message({ type: 'session.updated', session: { model: 'grok-voice-latest' } });
  await connecting;
  assert.deepEqual(events, ['open']);
  assert.equal(agent.getActiveModel(), 'grok-voice-3.0');
  await agent.disconnect();
});

test('Grok still rejects an unrelated model and releases the microphone', async t => {
  const { callbacks, events, sockets, track } = browser(t);
  const agent = createVoiceAgent('grok');
  const rejected = assert.rejects(agent.connect(config, callbacks), /Voice setup failed for grok/);
  await tick();
  sockets[0].open();
  sockets[0].message({ type: 'session.updated', session: { model: 'grok-voice-2.0' } });
  await rejected;
  assert.deepEqual(events, []);
  assert.equal(track.stop.mock.callCount(), 1);
});

test('only accepted tool results become evidence; an interrupted tool cannot speak in the next turn', async t => {
  const { callbacks, sockets, events } = browser(t);
  const agent = createVoiceAgent('openai');
  let finish!: () => void;
  callbacks.onToolCall = call => call.id === 'late'
    ? new Promise(resolve => { finish = () => resolve({ evidence: 'old' }); })
    : { evidence: 'current' };
  callbacks.onToolResult = (_, result) => events.push(String(result.evidence));
  callbacks.onTranscription = (_, answer) => events.push(answer);
  const connecting = agent.connect(config, callbacks);
  await tick();
  const socket = sockets[0];
  socket.open();
  socket.message({ type: 'session.updated' });
  await connecting;
  const request = (call_id: string) => {
    socket.message({ type: 'response.created' });
    socket.message({ type: 'response.function_call_arguments.done', name: 'read', call_id });
    socket.message({ type: 'response.done' });
  };
  request('late');
  socket.message({ type: 'input_audio_buffer.speech_started' });
  request('new');
  finish();
  await tick();
  assert.equal(socket.sent.filter(item => item.type === 'response.create').length, 1);
  socket.message({ type: 'response.created' });
  socket.message({ type: 'response.output_audio_transcript.delta', delta: 'Answer' });
  socket.message({ type: 'response.done' });
  assert.deepEqual(events, ['open', 'current', 'Answer']);
  await agent.disconnect();
});

test('Gemini waits for setupComplete; early close retries with a new token and ignores the stale socket', async t => {
  const { callbacks, events, sockets, requests, track, close } = browser(t);
  const agent = createVoiceAgent('gemini');
  const connecting = agent.connect(config, callbacks);
  await tick();
  const first = sockets[0];
  first.open();
  assert.equal(agent.isIdle(), false);
  assert.deepEqual(events, []);
  const stale = first.onmessage!;
  first.close();
  await tick();
  assert.deepEqual(requests, VOICE_MODELS.gemini);
  assert.equal(track.stop.mock.callCount(), 0);
  const second = sockets[1];
  second.open();
  stale({ data: '{"setupComplete":{}}' });
  assert.deepEqual(events, []);
  assert.match(second.url, /BidiGenerateContentConstrained\?access_token=.*temporary-2/);
  assert.equal(second.sent[0].setup.model, `models/${requests[1]}`);
  second.message({ setupComplete: {} });
  await connecting;
  assert.equal(agent.getActiveModel(), requests[1]);
  assert.deepEqual(events, ['open']);
  assert.equal(agent.announce('Not during greeting'), false);
  second.message({ serverContent: { turnComplete: true } });
  assert.equal(agent.announce('Alert'), true);
  await agent.disconnect();
  await agent.disconnect();
  assert.equal(second.readyState, 3);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(close.mock.callCount(), 2);
  assert.deepEqual(events, ['open']);
});

for (const provider of ['openai', 'grok'] as const) {
  test(`${provider} gates mic, playback, stop and idle announcements on acknowledged session`, async t => {
    const { callbacks, events, sockets, processor, track, stop, close } = browser(t);
    const agent = createVoiceAgent(provider);
    const connecting = agent.connect(config, callbacks);
    await tick();
    const socket = sockets[0];
    socket.open();
    socket.message({ type: 'session.created' });
    assert.deepEqual(events, []);
    assert.equal(processor.onaudioprocess, null);
    assert.equal(agent.announce('Too early'), false);
    assert.ok(socket.protocols.includes(provider === 'grok'
      ? 'xai-client-secret.temporary-1' : 'openai-insecure-api-key.temporary-1'));
    socket.message({ type: 'session.updated', session: { model: VOICE_MODELS[provider][0] } });
    await connecting;
    const capture = processor.onaudioprocess as unknown as (event: object) => void;
    const frame = { inputBuffer: { getChannelData: () => new Float32Array(4) } };
    agent.setMuted(true);
    capture(frame);
    assert.equal(track.enabled, false);
    assert.equal(socket.sent.length, 1);
    agent.setMuted(false);
    capture(frame);
    assert.equal(socket.sent.at(-1).type, 'input_audio_buffer.append');
    assert.equal(agent.announce('First'), true);
    assert.equal(agent.announce('Concurrent'), false);
    socket.message({ type: 'response.created' });
    socket.message({ type: 'response.output_audio.delta', delta: 'AAA=' });
    await tick();
    socket.message({ type: 'response.done' });
    assert.equal(agent.isIdle(), false); // server finished; speaker still draining
    agent.stopSpeaking();
    assert.equal(stop.mock.callCount(), 1);
    assert.equal(agent.isIdle(), true);
    socket.message({ type: 'response.created' });
    socket.message({ type: 'input_audio_buffer.speech_started' });
    socket.message({ type: 'response.done', response: { status: 'cancelled' } });
    assert.equal(agent.announce('During user speech'), false);
    socket.message({ type: 'response.created' });
    socket.message({ type: 'response.output_audio.delta', delta: 'AAA=' });
    agent.stopSpeaking();
    assert.equal(socket.sent.at(-1).type, 'response.cancel');
    socket.message({ type: 'response.output_audio.delta', delta: 'AAA=' });
    await tick();
    socket.close();
    assert.deepEqual(events, ['open', 'audio', 'close']);
    assert.equal(track.stop.mock.callCount(), 1);
    assert.equal(close.mock.callCount(), 2);
    assert.equal(processor.onaudioprocess, null);
  });
}

test('model mismatch followed by setup timeout rejects without exposing upstream data', async t => {
  const { callbacks, events, sockets, track, requests } = browser(t);
  const timeout = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => timeout.signal);
  const agent = createVoiceAgent('openai');
  const rejected = assert.rejects(agent.connect(config, callbacks), /^Error: Voice setup failed for openai\.$/);
  await tick();
  sockets[0].open();
  sockets[0].message({ type: 'session.updated', session: { model: 'unexpected-private-text' } });
  await tick();
  assert.equal(sockets[0].readyState, 3);
  assert.deepEqual(requests, VOICE_MODELS.openai);
  timeout.abort();
  await rejected;
  assert.equal(sockets[1].readyState, 3);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.deepEqual(events, []);
});

test('disconnect cancels a pending grant and stops late microphone tracks without minting', async t => {
  const { callbacks, stream, mediaDevices, track, requests } = browser(t);
  const agent = createVoiceAgent('gemini');
  let grant!: (value: typeof stream) => void;
  mediaDevices.getUserMedia = () => new Promise(resolve => { grant = resolve; });
  const rejected = assert.rejects(agent.connect(config, callbacks), { name: 'AbortError' });
  await agent.disconnect();
  await rejected;
  grant(stream);
  await tick();
  assert.equal(track.stop.mock.callCount(), 1);
  assert.deepEqual(requests, []);
});

test('a rejected session request does not retry another model or relay a provider error body', async t => {
  const { callbacks, sockets, events, track, requests } = browser(t, 401);
  const agent = createVoiceAgent('gemini');
  await assert.rejects(agent.connect(config, callbacks), { message: 'Sign in to use voice.' });
  assert.equal(requests.length, 1);
  assert.equal(sockets.length, 0);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.deepEqual(events, []);
});

test('disconnect during setup closes the pending socket without starting fallback', async t => {
  const { callbacks, sockets, events, track, requests } = browser(t);
  const agent = createVoiceAgent('gemini');
  const rejected = assert.rejects(agent.connect(config, callbacks), { name: 'AbortError' });
  await tick();
  sockets[0].open();
  await agent.disconnect();
  await rejected;
  assert.equal(sockets[0].readyState, 3);
  assert.equal(requests.length, 1);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.deepEqual(events, []);
});

test('active failure cleans up; outstanding tool results cannot enter a replacement session', async t => {
  const { callbacks, sockets, events, track } = browser(t);
  const agent = createVoiceAgent('grok');
  let finish!: () => void;
  callbacks.onToolCall = () => new Promise(resolve => { finish = () => resolve({ ok: true }); });
  const first = agent.connect(config, callbacks);
  await tick();
  sockets[0].open();
  sockets[0].message({ type: 'session.updated' });
  await first;
  sockets[0].message({ type: 'response.function_call_arguments.done', name: 'read', call_id: '1' });
  sockets[0].message({ type: 'response.done' });
  assert.equal(agent.isIdle(), false);
  sockets[0].message({ type: 'error', error: { message: 'private contents' } });
  assert.equal(track.stop.mock.callCount(), 1);
  assert.deepEqual(events, ['open', 'Voice session interrupted.']);
  const second = agent.connect(config, callbacks);
  await tick();
  sockets[1].open();
  sockets[1].message({ type: 'session.updated' });
  await second;
  finish();
  await tick();
  assert.equal(sockets[0].sent.length, 1);
  assert.equal(sockets[1].sent.length, 1);
  await agent.disconnect();
});
