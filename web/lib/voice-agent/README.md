# Dashboard voice agent

The browser streams microphone audio directly to the selected provider. Voice is
optional and read-only: tool handlers must limit access to approved dashboard
queries. Audio, instructions, transcripts and tool results can contain private
information. Do not log them or persist credentials. Network answers use the
dashboard's monitoring tools; web search is not enabled.

## Setup

Configure each provider in server settings or via `GEMINI_API_KEY`,
`OPENAI_API_KEY` or `GROK_API_KEY` on the **server**. Stored values take
precedence. Never expose those variables through a public build prefix.
Use HTTPS (or localhost), sign in, enable voice, and allow microphone access.
The browser needs Web Audio, WebSocket, `getUserMedia`, and modern AbortSignal APIs.

- `GET /api/settings/client` returns only `configured: { gemini, grok, openai }`
  booleans, `voiceProvider`, `voiceVoice` and `enableVoiceAgent`. Configured means
  a key is present, not that the account has access to every model.
- `POST /api/voice/session` takes same-origin JSON `{ provider, model }` and
  returns `{ provider, model, token }` with `Cache-Control: private, no-store`.
  A signed-in session is required even if public dashboard viewing is enabled.
  Setup must be complete, voice enabled, and the model in `providers/models.ts`.
  There is no browser key fallback. Each attempt obtains a fresh credential.
- The server issues [Gemini Live ephemeral tokens](https://ai.google.dev/gemini-api/docs/ephemeral-tokens)
  through `@google/genai` v1alpha, constrained to one use, the requested model
  and audio output. New sessions must start within 60 seconds; an established
  Gemini session has a 30-minute token lifetime. For
  [OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime-websocket/)
  and [xAI Voice Agent](https://docs.x.ai/developers/model-capabilities/audio/voice-agent),
  the server requests 60-second client secrets at each provider's
  `/v1/realtime/client_secrets` endpoint. These are sensitive until expiry.

## Provider contract

`useVoiceAgent` owns the dashboard state. For direct usage, create an agent when
the user asks to connect and supply callbacks from `base-types.ts`:

```ts
import { createVoiceAgent } from './providers';
import type { VoiceAgentCallbacks } from './base-types';

async function start(callbacks: VoiceAgentCallbacks) {
  const agent = createVoiceAgent('gemini');
  await agent.connect({
    systemInstruction: 'Summarize the available read-only dashboard metrics.',
    voiceName: 'Kore',
  }, callbacks);
  return agent;
}
```

`connect` resolves and `onOpen` fires only after provider setup is acknowledged.
`getActiveModel()` is available in `onOpen`. A socket opening alone is not
readiness. Each attempt has a 12-second deadline after microphone permission.

- Gemini: `gemini-4-live`, then `gemini-3.1-flash-live-preview` on setup
  failure. Waits for `setupComplete` on the constrained Live socket. Only the
  primary receives asynchronous tool behavior and `WHEN_IDLE` scheduling.
- OpenAI: `gpt-realtime`, then `gpt-realtime-mini`. Uses the GA session schema.
- Grok: the WebSocket requests `grok-voice-3.0` and accepts that model or
  its current alias `grok-voice-latest`. Legacy voice choices are mapped to
  lowercase Grok IDs (for example, Gemini's Charon becomes `leo`). Both
  Realtime providers wait for `session.updated` and check any reported model.

Set `model` to an allowed fallback to start there. There is no cross-provider
failover. `tools` accepts generic declarations; `onToolCall` returns a result
object. `onTranscription(userText, agentText)` reports completed turns.
`onAudioData` receives decoded playback buffers.

- `setMuted(boolean)` disables or enables the microphone track and audio sends.
- `stopSpeaking()` flushes queued audio and suppresses the current reply.
- `isIdle()` checks readiness, speech, generation, tools and queued playback.
  `announce(text)` returns `false` if busy or blank. It never queues a retry.
- `disconnect()` cancels setup, closes the socket and audio contexts, stops
  microphone tracks and discards late results. Await it on explicit disconnect;
  call it on unmount. A cancelled `connect()` rejects with `AbortError`.
  Setup failures reject `connect()`; established sessions report a sanitized
  `onError` or `onClose`. Explicit disconnect does not fire `onClose`.

Run `npx tsx --test tests/providers.test.ts` from `web/` for simulated provider,
microphone and credential tests. Those tests do not verify a live account's
model availability.
