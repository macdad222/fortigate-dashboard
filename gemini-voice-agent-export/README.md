# Gemini Voice Agent

A reusable TypeScript module for building real-time voice AI agents using Google's Gemini Multimodal Live API.

## Features

- Real-time bidirectional audio streaming (speak & listen simultaneously)
- Automatic interruption handling (user can interrupt the agent mid-sentence)
- Tool/function calling support for grounded responses
- Transcription events for both user and agent speech
- Configurable persona and voice

## Installation

Copy this folder into your project, then install the required dependency:

```bash
npm install @google/genai
```

## Quick Start

```typescript
import { GeminiVoiceAgent, AgentConfig, AgentCallbacks } from './gemini-voice-agent-export';

const config: AgentConfig = {
  apiKey: 'YOUR_GEMINI_API_KEY',
  systemInstruction: 'You are a helpful assistant named Alex. Be friendly and concise.',
  voiceName: 'Kore', // Options: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede'
};

const callbacks: AgentCallbacks = {
  onOpen: () => console.log('Connected!'),
  onClose: () => console.log('Disconnected'),
  onError: (e) => console.error('Error:', e),
  onAudioData: (buffer) => {
    // Use for audio visualization
  },
  onTranscription: (user, agent) => {
    console.log(`User said: ${user}`);
    console.log(`Agent said: ${agent}`);
  },
};

const agent = new GeminiVoiceAgent();
await agent.connect(config, callbacks);

// Later, to disconnect:
await agent.disconnect();
```

## Adding Tools (Function Calling)

You can give the agent tools to "see" or "do" things in your application:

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

const config: AgentConfig = {
  apiKey: 'YOUR_API_KEY',
  systemInstruction: 'You are a weather assistant.',
  tools: [getWeatherTool],
};

const callbacks: AgentCallbacks = {
  // ... other callbacks
  onToolCall: async (fc: FunctionCall) => {
    if (fc.name === 'get_weather') {
      const location = fc.args?.location as string;
      // Fetch real weather data or return mock
      return { temperature: 72, conditions: 'Sunny', location };
    }
    return { error: 'Unknown tool' };
  },
};
```

## Configuration Options

### AgentConfig

| Property | Type | Required | Description |
|----------|------|----------|-------------|
| `apiKey` | `string` | Yes | Your Google Gemini API key |
| `systemInstruction` | `string` | Yes | The persona/prompt for the agent |
| `model` | `string` | No | Gemini model (default: `gemini-2.5-flash-native-audio-preview-09-2025`) |
| `voiceName` | `string` | No | Voice selection (default: `Kore`) |
| `tools` | `FunctionDeclaration[]` | No | Array of tool definitions |

### AgentCallbacks

| Callback | Required | Description |
|----------|----------|-------------|
| `onOpen` | Yes | Called when connection is established |
| `onClose` | Yes | Called when connection is closed |
| `onError` | Yes | Called on error |
| `onAudioData` | Yes | Called with audio buffer for visualization |
| `onTranscription` | No | Called with transcripts after each turn |
| `onToolCall` | No | Called when agent invokes a tool; return the result |

## Files

- `gemini-client.ts` - Main agent class
- `audio-utils.ts` - PCM audio encoding/decoding utilities
- `types.ts` - TypeScript interfaces and enums

## Requirements

- Browser with Web Audio API support
- Microphone permissions
- Google Gemini API key with access to the Live API

## License

MIT

