# Gemini Voice Agent

A standalone, reusable TypeScript module for building real-time voice AI agents using Google's **Gemini 3.1 Flash Live API**.

Drop this folder into any web project to get a fully working voice agent with tool calling, transcription, and Google Search grounding — no framework dependencies required.

## Features

- **Real-time audio-to-audio** — native speech processing, no separate STT/TTS pipeline
- **Bidirectional streaming** — speak and listen simultaneously via WebSocket
- **Barge-in support** — users can interrupt mid-sentence; playback flushes immediately
- **Tool / function calling** — the agent can invoke your application's functions
- **Google Search grounding** — answers questions beyond your tools using web search
- **Transcription** — get text transcripts of both user and agent speech
- **Configurable persona & voice** — set any system instruction and choose from 5 voices
- **Multi-part event handling** — correctly processes Gemini 3.1's combined audio+transcript events

## Installation

Copy this folder into your project, then install the required dependency:

```bash
npm install @google/genai
```

Requires `@google/genai` version **1.47.0 or later** for Gemini 3.1 support.

## Quick Start

```typescript
import { GeminiVoiceAgent, AgentConfig, AgentCallbacks } from './gemini-voice-agent';

const config: AgentConfig = {
  apiKey: 'YOUR_GEMINI_API_KEY',
  systemInstruction: 'You are a helpful assistant named Alex. Be friendly and concise.',
  voiceName: 'Kore',
};

const callbacks: AgentCallbacks = {
  onOpen: () => console.log('Connected!'),
  onClose: () => console.log('Disconnected'),
  onError: (e) => console.error('Error:', e),
  onAudioData: (buffer) => {
    // Use for audio visualization (waveform, volume meter, etc.)
  },
  onTranscription: (userText, agentText) => {
    console.log(`User: ${userText}`);
    console.log(`Agent: ${agentText}`);
  },
};

const agent = new GeminiVoiceAgent();
await agent.connect(config, callbacks);

// Later:
await agent.disconnect();
```

## Adding Tools (Function Calling)

Give the agent tools to query data or perform actions in your application:

```typescript
import { FunctionDeclaration, Type, FunctionCall } from '@google/genai';

const getWeatherTool: FunctionDeclaration = {
  name: 'get_weather',
  description: 'Get the current weather for a location',
  parameters: {
    type: Type.OBJECT,
    properties: {
      location: {
        type: Type.STRING,
        description: 'The city name, e.g. "San Francisco"',
      },
    },
    required: ['location'],
  },
};

// Tools with no parameters should omit the `parameters` field entirely:
const getTimeTool: FunctionDeclaration = {
  name: 'get_current_time',
  description: 'Get the current date and time',
  // No parameters field — Gemini 3.1 rejects empty parameter objects
};

const config: AgentConfig = {
  apiKey: 'YOUR_API_KEY',
  systemInstruction: 'You are a weather assistant.',
  tools: [getWeatherTool, getTimeTool],
};

const callbacks: AgentCallbacks = {
  // ... other callbacks ...
  onToolCall: async (fc: FunctionCall) => {
    if (fc.name === 'get_weather') {
      const location = fc.args?.location as string;
      return { temperature: 72, conditions: 'Sunny', location };
    }
    if (fc.name === 'get_current_time') {
      return { time: new Date().toISOString() };
    }
    return { error: 'Unknown tool' };
  },
};
```

> **Note:** Function calling in Gemini 3.1 is **synchronous** — the model pauses and waits for your tool response before generating further audio output.

## Google Search Grounding

Search grounding is **enabled by default**. When the user asks a question that can't be answered by your declared tools, the model automatically searches the web.

No configuration needed — it works out of the box. Examples:
- "What are the latest security advisories for FortiOS?"
- "What's the weather in Tokyo?"
- "Explain what SD-WAN is"

## Configuration Reference

### AgentConfig

| Property | Type | Required | Default | Description |
|----------|------|----------|---------|-------------|
| `apiKey` | `string` | Yes | — | Your Google Gemini API key |
| `systemInstruction` | `string` | Yes | — | The persona/prompt for the agent |
| `model` | `string` | No | `gemini-3.1-flash-live-preview` | Gemini model identifier |
| `voiceName` | `string` | No | `Kore` | Agent voice (`Puck`, `Charon`, `Kore`, `Fenrir`, `Aoede`) |
| `tools` | `FunctionDeclaration[]` | No | — | Tool definitions the agent can invoke |

### AgentCallbacks

| Callback | Required | Description |
|----------|----------|-------------|
| `onOpen` | Yes | WebSocket connected, audio streaming started |
| `onClose` | Yes | WebSocket closed |
| `onError` | Yes | Error occurred |
| `onAudioData` | Yes | Decoded audio buffer received (for visualization) |
| `onTranscription` | No | Turn completed with user + agent text transcripts |
| `onToolCall` | No | Agent invoked a tool; return the result object |

## Audio Format

| Direction | Sample Rate | Format | Channels |
|-----------|-------------|--------|----------|
| Input (mic → Gemini) | 16,000 Hz | 16-bit PCM, base64 | Mono |
| Output (Gemini → speaker) | 24,000 Hz | 16-bit PCM, base64 | Mono |

The module handles all encoding, decoding, and audio context management internally.

## Files

| File | Description |
|------|-------------|
| `gemini-client.ts` | Main `GeminiVoiceAgent` class — WebSocket, audio pipeline, tool dispatch |
| `audio-utils.ts` | PCM encoding/decoding, base64 conversion, sample rate constants |
| `types.ts` | `AgentConfig`, `AgentCallbacks`, `ConnectionState` interfaces |
| `index.ts` | Barrel exports for clean imports |

## Gemini 3.1 Migration Notes

If you're upgrading from code that used Gemini 2.5:

1. **Model string** — `gemini-3.1-flash-live-preview` replaces `gemini-2.5-flash-native-audio-*`
2. **Thinking** — Uses `thinkingLevel` (`MINIMAL`/`LOW`/`MEDIUM`/`HIGH`) instead of `thinkingBudget`
3. **Multi-part events** — A single server message can contain audio + transcript; iterate all parts
4. **Audio input** — Use `sendRealtimeInput({ audio: blob })` instead of `{ media: blob }`
5. **Tool parameters** — Omit `parameters` for no-arg functions (empty objects cause 400 errors)
6. **Sync-only tools** — Function calling is synchronous; model waits for your response
7. **Not yet supported** — Proactive audio, affective dialog, async function calling

## Requirements

- Browser with Web Audio API and WebSocket support
- Microphone permissions (HTTPS required on non-localhost)
- Google Gemini API key with Live API access
- `@google/genai` >= 1.47.0

## License

MIT
