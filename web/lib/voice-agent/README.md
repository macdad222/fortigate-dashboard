# Voice Agent Module

A multi-provider, real-time voice AI module for web applications. Supports **Google Gemini 3.1 Flash Live**, **xAI Grok**, and **OpenAI Realtime** through a unified interface.

Built for the FortiGate Dashboard but designed to be portable — swap out the tools and system instruction to use in any project.

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  useVoiceAgent() — React hook                       │
│  Manages state, provider selection, tool dispatch   │
├─────────────────────────────────────────────────────┤
│  IVoiceAgent — Common interface                     │
│  connect() / disconnect() / getActiveModel()        │
├──────────┬──────────────┬───────────────────────────┤
│ Gemini   │ Grok         │ OpenAI                    │
│ 3.1 Live │ Realtime API │ Realtime API              │
└──────────┴──────────────┴───────────────────────────┘
```

## Quick Start (React)

```tsx
import { useVoiceAgent } from '@/lib/voice-agent';

function MyApp() {
  const [state, actions] = useVoiceAgent({
    apiKeys: { gemini: process.env.GEMINI_API_KEY },
    defaultProvider: 'gemini',
    getDashboardData: () => myData,
    getTrendData: () => myTrends,
  });

  return (
    <div>
      <button onClick={() => actions.toggle()}>
        {state.isConnected ? 'Stop' : 'Start'} Voice
      </button>
      <p>Status: {state.connectionState}</p>
      {state.transcript.map(t => (
        <p key={t.id}><b>{t.speaker}:</b> {t.text}</p>
      ))}
    </div>
  );
}
```

## Quick Start (Without React)

```typescript
import { createVoiceAgent, VoiceAgentConfig, VoiceAgentCallbacks } from '@/lib/voice-agent';

const agent = createVoiceAgent('gemini');

const config: VoiceAgentConfig = {
  apiKey: 'YOUR_API_KEY',
  systemInstruction: 'You are a helpful assistant.',
};

const callbacks: VoiceAgentCallbacks = {
  onOpen: () => console.log('Connected'),
  onClose: () => console.log('Disconnected'),
  onError: (e) => console.error(e),
  onAudioData: (buffer) => { /* visualize */ },
  onTranscription: (user, agent) => console.log(user, agent),
  onToolCall: async (fc) => {
    // handle tool call, return result
    return { result: 'done' };
  },
};

await agent.connect(config, callbacks);
```

## Customizing for Your Project

### 1. Define Your Tools

Replace `tools.ts` with your own tool declarations and handlers:

```typescript
// tools.ts
import { ToolDeclaration } from './base-types';

export const myTools: ToolDeclaration[] = [
  {
    name: 'get_order_status',
    description: 'Look up the status of a customer order',
    parameters: {
      type: 'object',
      properties: {
        order_id: {
          type: 'string',
          description: 'The order ID to look up',
        },
      },
      required: ['order_id'],
    },
  },
  {
    name: 'get_inventory',
    description: 'Check current inventory levels',
    parameters: {
      type: 'object',
      properties: {},  // No parameters — will be omitted in Gemini format
      required: [],
    },
  },
];
```

### 2. Set Your System Instruction

Update the `SYSTEM_INSTRUCTION` constant in `useVoiceAgent.ts`:

```typescript
const SYSTEM_INSTRUCTION = `You are a customer service agent for Acme Corp.
You help customers check order status, track shipments, and answer product questions.
Be friendly, concise, and helpful.`;
```

### 3. Wire Up Tool Handlers

Update the `handleToolCall` function in `useVoiceAgent.ts` to dispatch your tools:

```typescript
const handleToolCall = async (fc: FunctionCall) => {
  switch (fc.name) {
    case 'get_order_status':
      return await fetchOrderStatus(fc.args.order_id);
    case 'get_inventory':
      return await fetchInventory();
    default:
      return { error: `Unknown tool: ${fc.name}` };
  }
};
```

## File Reference

| File | Purpose |
|------|---------|
| `index.ts` | Barrel exports — import everything from here |
| `base-types.ts` | Provider-agnostic interfaces (`IVoiceAgent`, `VoiceAgentConfig`, `ToolDeclaration`, etc.) |
| `audio-utils.ts` | PCM encoding/decoding, base64 conversion, resampling utilities |
| `tool-adapter.ts` | Converts `ToolDeclaration[]` to provider-specific formats (Gemini/Grok/OpenAI) |
| `tools.ts` | Application-specific tool declarations and `executeToolCall()` handler |
| `useVoiceAgent.ts` | React hook — state management, provider lifecycle, tool dispatch |
| `providers/index.ts` | Provider factory, voice maps, provider info |
| `providers/gemini-client.ts` | Gemini 3.1 Flash Live implementation |
| `providers/grok-client.ts` | xAI Grok Realtime implementation |
| `providers/openai-client.ts` | OpenAI Realtime implementation |

## Key Interfaces

### VoiceAgentConfig

```typescript
interface VoiceAgentConfig {
  apiKey: string;              // Provider API key
  systemInstruction: string;   // Agent persona / system prompt
  model?: string;              // Model override (provider-specific)
  voiceName?: string;          // Voice selection
  tools?: ToolDeclaration[];   // Tool/function declarations
}
```

### VoiceAgentCallbacks

```typescript
interface VoiceAgentCallbacks {
  onOpen: () => void;
  onClose: (event: any) => void;
  onError: (error: any) => void;
  onAudioData: (audioBuffer: AudioBuffer) => void;
  onTranscription?: (userText: string, agentText: string) => void;
  onToolCall?: (fc: FunctionCall) => Promise<Record<string, unknown>>;
}
```

### ToolDeclaration

```typescript
interface ToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, ToolParameterProperty>;
    required: string[];
  };
}
```

### useVoiceAgent Return

```typescript
const [state, actions] = useVoiceAgent(props);

// state
state.connectionState   // ConnectionState enum
state.isConnecting      // boolean
state.isConnected       // boolean
state.transcript        // TranscriptEntry[]
state.currentAudioBuffer // AudioBuffer | null
state.error             // string | null
state.activeProvider    // VoiceProvider | null
state.activeModel       // string | null

// actions
actions.connect(provider?)    // Start voice session
actions.disconnect()          // End voice session
actions.toggle(provider?)     // Toggle connect/disconnect
actions.clearTranscript()     // Clear transcript history
```

## Gemini Live Specifics

The Gemini provider targets Gemini 4 Live (`gemini-4-live`) and features are gated per model in `getModelCapabilities()`:

- **Thinking level** — Set to `MINIMAL` for lowest latency (Gemini 4 and 3.1)
- **Asynchronous function calling** (Gemini 4 only) — Each tool declares a `behavior`. Live dashboard lookups are `BLOCKING`; historical analytics tools (`get_wan_sla_report`, `get_historical_top_devices`, `get_new_devices`) are `NON_BLOCKING` so the agent keeps talking while `/api/analytics` runs, and their responses use `scheduling: WHEN_IDLE`
- **Google Search grounding** — Enabled by default alongside function declarations
- **Multi-part events** — Correctly iterates all parts per server message
- **Audio field** — Uses `sendRealtimeInput({ audio: ... })` instead of deprecated `media`
- **Tool format** — Omits `parameters` for no-arg functions to avoid 400 errors
- **Fallback model** — Automatically falls back to `gemini-3.1-flash-live-preview` if Gemini 4 Live is unavailable. 3.1 only supports synchronous function calling, so `behavior` is stripped from tool declarations for it

## Supported Providers

| Provider | Model | Voice Options |
|----------|-------|---------------|
| Gemini | `gemini-4-live` (fallback `gemini-3.1-flash-live-preview`) | Kore, Puck, Charon, Fenrir, Aoede |
| Grok | xAI Realtime | Sal, Rex, Leo, Ara, Eve |
| OpenAI | `gpt-4o-realtime-preview` | alloy, echo, shimmer, ash, coral |

## Dependencies

- `@google/genai` >= 1.47.0 (for Gemini provider)
- React 18+ (for `useVoiceAgent` hook only — providers work standalone)
- Browser with Web Audio API, WebSocket, and getUserMedia support
