# Gemini voice agent — legacy reference

This directory is a historical standalone example, **not the dashboard's
current provider**. Its `AgentConfig` still accepts a long-lived key, opens an
unconstrained client and considers socket open to be readiness. Do not deploy
that example in a browser, embed a provider key in a bundle or send one from
an API route. Passing an ephemeral token into the old example alone is not a
migration: Gemini also requires the constrained v1alpha connection.

For a browser integration use the [maintained voice agent](../web/lib/voice-agent/README.md).
It has separate server and browser responsibilities:

1. Keep the Gemini key only in server settings or the server process. The
   [authenticated session route](../web/app/api/voice/session/route.ts) uses
   [the server issuer](../web/lib/voice-agent/providers/session.server.ts) and
   `@google/genai` to mint a single-use, model-constrained
   [Live ephemeral token](https://ai.google.dev/gemini-api/docs/ephemeral-tokens).
2. In the browser, use `createVoiceAgent('gemini')` with `systemInstruction`,
   optional `voiceName` and optional read-only `tools`. The provider requests
   a new token at connect time and again on fallback. It waits for
   `setupComplete` before sending audio. Never log the socket URL, tool data,
   errors from upstream services or transcripts.
3. Use `setMuted`, `stopSpeaking`, `isIdle` and `announce` for in-session
   controls. Call `disconnect()` when finished and on component unmount so the
   socket, microphone tracks, pending work and audio contexts are released.

## Porting tool definitions

The standalone example uses SDK `FunctionDeclaration` objects. The maintained
provider accepts generic `ToolDeclaration` objects; `fromGeminiTools` in
[`tool-adapter.ts`](../web/lib/voice-agent/tool-adapter.ts) converts existing
declarations. Keep handlers narrow, validate arguments and return only the
data required to answer the question. The Gemini adapter omits empty
parameters for no-argument tools and strips asynchronous behavior for the
3.1 fallback. Gemini audio is mono PCM16 at 16 kHz input and 24 kHz output.

The legacy `gemini-client.ts`, `types.ts`, `audio-utils.ts` and `index.ts` are
retained for comparison, not used by the dashboard.

## License

MIT
