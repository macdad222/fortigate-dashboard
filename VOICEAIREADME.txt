================================================================================
                    FORTIGATE DASHBOARD - VOICE AI AGENT
                         Technical Documentation
================================================================================

OVERVIEW
--------
The FortiGate Dashboard includes a real-time Voice AI Agent powered by Google's
Gemini 3.1 Flash Live API. This agent allows users to query network status,
check system health, and control the dashboard using natural voice conversation.

The agent is named "FortiGuard" and acts as a knowledgeable network assistant
that can interpret metrics, provide context, and proactively flag concerns.

The voice agent module is designed as a portable, multi-provider architecture
that can be reused across projects. See the "REUSING THIS MODULE" section for
integration guidance.


================================================================================
                              ARCHITECTURE
================================================================================

┌─────────────────────────────────────────────────────────────────────────────┐
│                           USER'S BROWSER                                    │
│                                                                             │
│  ┌───────────────┐    ┌──────────────────┐    ┌────────────────────────┐   │
│  │  Microphone   │───▶│  Web Audio API   │───▶│  VoiceAgent Provider   │   │
│  │  (getUserMedia)    │  (16kHz PCM)     │    │  (WebSocket Client)    │   │
│  └───────────────┘    └──────────────────┘    └───────────┬────────────┘   │
│                                                           │                 │
│  ┌───────────────┐    ┌──────────────────┐                │                 │
│  │  Speaker      │◀───│  Audio Playback  │◀───────────────┘                 │
│  │  Output       │    │  (24kHz PCM)     │                                  │
│  └───────────────┘    └──────────────────┘                                  │
│                                                                             │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │                      Tool Execution Layer                            │  │
│  │  - get_system_status      - get_sdwan_health      - get_wifi_clients │  │
│  │  - get_bandwidth_stats    - get_current_speeds    - get_switch_clients│  │
│  │  - get_client_count       - get_security_stats    - get_recent_threats│  │
│  │  - get_top_devices        - get_top_applications                      │  │
│  │  - change_time_range      - refresh_dashboard                         │  │
│  │  + Google Search grounding (automatic)                                │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                          WebSocket (wss://) │  Provider-specific protocol
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                       LLM PROVIDER (swappable)                              │
│                                                                             │
│  ┌─────────────────────┐  ┌──────────────────┐  ┌───────────────────┐     │
│  │  Google Gemini       │  │  xAI Grok         │  │  OpenAI Realtime  │     │
│  │  3.1 Flash Live      │  │  (Realtime API)   │  │  (Realtime API)   │     │
│  │  (PRIMARY)           │  │                    │  │                    │     │
│  └─────────────────────┘  └──────────────────┘  └───────────────────┘     │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘


================================================================================
                         PROVIDER ARCHITECTURE
================================================================================

The voice agent uses a multi-provider design with a common interface:

  IVoiceAgent (interface)
    ├── GeminiVoiceAgent   - Google Gemini 3.1 Flash Live API
    ├── GrokVoiceAgent     - xAI Grok Realtime API
    └── OpenAIVoiceAgent   - OpenAI Realtime API

Each provider implements the same IVoiceAgent interface:
  - connect(config, callbacks)  - Start session with audio pipeline
  - disconnect()                - End session and clean up resources
  - getActiveModel()            - Return the model string in use

Provider selection is handled by createVoiceAgent(provider) factory function.
The useVoiceAgent() React hook abstracts all provider logic behind a single API.


================================================================================
                    GEMINI 3.1 FLASH LIVE - MODEL DETAILS
================================================================================

MODEL
-----
Primary (dashboard, since Dec 2026): gemini-4-live
Fallback: gemini-3.1-flash-live-preview
(The details below describe 3.1. Gemini 4 Live adds asynchronous function
calling: per-tool BLOCKING / NON_BLOCKING behavior, used by the dashboard's
historical analytics tools.)
Type: Multimodal Live (real-time audio-to-audio streaming)

CAPABILITIES
------------
  - Native audio I/O (no separate STT/TTS pipeline)
  - Real-time bidirectional streaming via WebSocket
  - Function/tool calling (synchronous)
  - Google Search grounding
  - Input and output transcription
  - Barge-in / interruption handling
  - Thinking support (configurable levels)
  - Multi-part server events (audio + transcript in one message)

TOKEN LIMITS
------------
  - Input: 131,072 tokens
  - Output: 65,536 tokens

THINKING LEVELS
---------------
The thinkingConfig.thinkingLevel controls how much the model reasons before
responding. Lower levels = lower latency, higher levels = deeper reasoning.

  MINIMAL   - Fastest response, least reasoning (current default)
  LOW       - Slight reasoning with minimal latency impact
  MEDIUM    - Balanced reasoning and latency
  HIGH      - Deep reasoning, highest latency

CONNECTION
----------
Protocol: WebSocket (wss://)
Library: @google/genai (Google Gen AI SDK for JavaScript, v1.47.0+)
Authentication: API Key (passed in connection config)

SETUP CONFIGURATION
--------------------
{
  model: 'gemini-3.1-flash-live-preview',
  config: {
    responseModalities: ['AUDIO'],
    systemInstruction: '...',
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: 'Kore' }
      }
    },
    tools: [
      { functionDeclarations: [...] },
      { googleSearch: {} }
    ],
    thinkingConfig: { thinkingLevel: 'MINIMAL' },
    inputAudioTranscription: {},
    outputAudioTranscription: {}
  }
}

GOOGLE SEARCH GROUNDING
-----------------------
Search grounding is enabled by including { googleSearch: {} } in the tools
array alongside function declarations. This allows the agent to answer
questions that go beyond local dashboard data by searching the web.

Example queries that trigger search grounding:
  - "What are the latest FortiOS security advisories?"
  - "What CVEs affect FortiGate 7.4?"
  - "What is the recommended firmware for FortiGate 90G?"

VOICE OPTIONS
-------------
Available prebuilt voices (set via config.voiceName):
  - Kore (default) - Neutral, clear
  - Puck           - Casual, friendly
  - Charon         - Deep, authoritative
  - Fenrir         - Strong, bold
  - Aoede          - Warm, melodic

MIGRATION NOTES (from Gemini 2.5)
----------------------------------
Key differences when upgrading from 2.5 to 3.1:

1. Thinking: Uses thinkingLevel ('MINIMAL','LOW','MEDIUM','HIGH') instead
   of thinkingBudget (numeric). Default is MINIMAL for lowest latency.

2. Multi-part events: A single server event can contain multiple parts
   (audio + transcript). Code must iterate all parts per message.

3. Audio input: Use the 'audio' field in sendRealtimeInput() instead of
   the deprecated 'media' / 'mediaChunks' field.

4. Tool parameters: Functions with no parameters should omit the
   parameters field entirely (empty properties objects cause bad requests).

5. Function calling: Synchronous only. The model waits for your tool
   response before continuing.

6. Not supported in 3.1 (yet): Proactive audio, affective dialog,
   async function calling.


================================================================================
                         AUDIO PROCESSING
================================================================================

INPUT (Microphone to Gemini)
----------------------------
- Sample Rate: 16,000 Hz (16kHz)
- Format: 16-bit PCM (Int16)
- Channels: 1 (Mono)
- Chunk Size: 4096 samples per frame
- Encoding: Base64 for WebSocket transmission
- MIME Type: audio/pcm;rate=16000

OUTPUT (Gemini to Speaker)
--------------------------
- Sample Rate: 24,000 Hz (24kHz)
- Format: 16-bit PCM (Int16)
- Channels: 1 (Mono)
- Decoding: Base64 → Int16 → Float32
- Playback: Web Audio API AudioBufferSourceNode

AUDIO PIPELINE
--------------
1. getUserMedia() captures microphone stream
2. AudioContext resamples to 16kHz
3. ScriptProcessorNode captures Float32 samples
4. Samples converted to Int16 PCM
5. Base64 encoded and sent via sendRealtimeInput({ audio: ... })
6. Gemini processes and returns audio chunks
7. Server event may contain multiple parts (audio + transcript)
8. Audio chunks decoded from Base64 to Int16
9. Converted to Float32 AudioBuffer
10. Played through AudioBufferSourceNode with queued scheduling
11. Interruptions flush the playback queue immediately


================================================================================
                         FUNCTION TOOLS
================================================================================

The Voice Agent has access to 13 tools for querying dashboard data, plus
Google Search grounding for web queries:

┌──────────────────────────────────────────────────────────────────────────────┐
│ SYSTEM MONITORING                                                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_system_status                                                            │
│   Description: Get FortiGate system status including CPU, memory, disk,      │
│                uptime, hostname, and firmware version                        │
│   Parameters: None                                                           │
│   Returns: hostname, version, serial, uptime, cpuUsage, memoryUsage,        │
│            diskUsage, summary                                                │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_sdwan_health                                                             │
│   Description: Get SD-WAN health metrics for all WAN interfaces              │
│   Parameters: interface_name (optional) - filter by interface                │
│   Returns: Array of {interface, status, latency, jitter, packetLoss}        │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_bandwidth_stats                                                          │
│   Description: Get bandwidth/throughput statistics for network interfaces    │
│   Parameters: interface_name (optional) - filter by interface                │
│   Returns: Array of {interface, status, txBytes, rxBytes, txPackets, ...}   │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_current_speeds                                                           │
│   Description: Get current download/upload speeds from bandwidth chart       │
│   Parameters: None                                                           │
│   Returns: currentDownloadSpeed, currentUploadSpeed, averageDownloadSpeed,  │
│            averageUploadSpeed, peakDownloadSpeed, peakUploadSpeed           │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│ CLIENT MONITORING                                                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_client_count                                                             │
│   Description: Get count of connected WiFi and switch clients                │
│   Parameters: None                                                           │
│   Returns: wifiClients, switchClients, total, summary                       │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_wifi_clients                                                             │
│   Description: Get detailed info about connected WiFi clients                │
│   Parameters: ssid (optional) - filter by network name                       │
│   Returns: Array of {hostname, ip, mac, ssid, signalStrength, channel}      │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_switch_clients                                                           │
│   Description: Get devices connected via FortiSwitch ethernet                │
│   Parameters: None                                                           │
│   Returns: Array of {hostname, ip, mac, switchName, port, vlan, status}     │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│ SECURITY MONITORING                                                          │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_security_stats                                                           │
│   Description: Get security statistics and enabled features                  │
│   Parameters: None                                                           │
│   Returns: enabledFeatures, threatsBlocked, intrusionsDetected,             │
│            malwareBlocked, sitesBlocked                                      │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_recent_threats                                                           │
│   Description: Get recent security threat events                             │
│   Parameters: severity (optional) - filter by level                          │
│   Returns: Array of {timestamp, type, severity, sourceIp, action, ...}      │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│ BANDWIDTH ANALYSIS                                                           │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_top_devices                                                              │
│   Description: Get top bandwidth-consuming devices                           │
│   Parameters: limit (optional) - number of devices (default: 5)              │
│   Returns: Array of {rank, hostname, ip, totalBytes, sent, received}        │
├──────────────────────────────────────────────────────────────────────────────┤
│ get_top_applications                                                         │
│   Description: Get top applications by bandwidth usage                       │
│   Parameters: limit (optional) - number of apps (default: 5)                 │
│   Returns: Array of {rank, name, category, totalBytes, sessions}            │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│ DASHBOARD CONTROL                                                            │
├──────────────────────────────────────────────────────────────────────────────┤
│ change_time_range                                                            │
│   Description: Change dashboard historical chart time range                  │
│   Parameters: range (required) - "1h", "6h", "24h", "7d", or "30d"          │
│   Returns: success, newRange, summary                                        │
├──────────────────────────────────────────────────────────────────────────────┤
│ refresh_dashboard                                                            │
│   Description: Force refresh all dashboard data                              │
│   Parameters: None                                                           │
│   Returns: success, summary                                                  │
└──────────────────────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────────────────────┐
│ WEB SEARCH (via Google Search Grounding)                                     │
├──────────────────────────────────────────────────────────────────────────────┤
│ Automatically enabled. The model uses Google Search when questions go        │
│ beyond local dashboard data (e.g., security advisories, firmware updates,    │
│ general networking questions).                                               │
└──────────────────────────────────────────────────────────────────────────────┘


================================================================================
                      METRIC THRESHOLDS & INTERPRETATION
================================================================================

The agent is trained to interpret metrics with the following thresholds:

LATENCY (Ping Time)
-------------------
< 30ms      : Excellent - ideal for gaming and video calls
30-60ms     : Good - suitable for most applications
60-100ms    : Fair - may notice slight delays in real-time apps
100-150ms   : Elevated - video calls may stutter
> 150ms     : Poor - noticeable lag, investigate the connection

JITTER (Latency Variation)
--------------------------
< 10ms      : Excellent - stable connection
10-30ms     : Acceptable - minor variation
30-50ms     : Elevated - may affect VoIP quality
> 50ms      : Poor - voice/video calls will have issues

PACKET LOSS
-----------
< 0.1%      : Normal - healthy connection
0.1-0.5%    : Minor - usually not noticeable
0.5-2%      : Moderate - may cause buffering
> 2%        : Significant - will impact streaming

CPU USAGE
---------
< 30%       : Light load - plenty of headroom
30-60%      : Moderate - normal operation
60-80%      : Elevated - monitor for spikes
80-95%      : High - may impact performance
> 95%       : Critical - firewall may drop packets

MEMORY USAGE
------------
< 50%       : Healthy - plenty available
50-70%      : Normal - typical operation
70-85%      : Elevated - still okay but watch it
85-95%      : High - consider investigation
> 95%       : Critical - risk of service impact


================================================================================
                         SYSTEM INSTRUCTION (PERSONA)
================================================================================

The agent operates with a detailed system instruction that defines its:

1. IDENTITY: "FortiGuard" - a voice assistant for FortiGate 90G firewall

2. MONITORING SCOPE:
   - System health (CPU, memory, disk, uptime)
   - SD-WAN performance (FiberInternet, SpectrumInternet, Starlink)
   - Connected clients (WiFi and ethernet)
   - Security status
   - Bandwidth usage
   - Network speeds

3. BEHAVIORAL GUIDELINES:
   - Be concise and conversational
   - Speak numbers naturally ("forty-five milliseconds" not "45ms")
   - ALWAYS interpret values with context
   - Proactively flag concerns
   - Compare interfaces when relevant
   - READ-ONLY dashboard - cannot make configuration changes

4. PERSONALITY:
   - Knowledgeable but friendly
   - Direct and informative
   - Proactive about potential issues


================================================================================
                              FILE STRUCTURE
================================================================================

web/lib/voice-agent/                    # Core voice agent module (reusable)
├── index.ts                            # Barrel exports
├── base-types.ts                       # Provider-agnostic interfaces
│   ├── VoiceProvider                   #   Type: 'gemini' | 'grok' | 'openai'
│   ├── ConnectionState                 #   Enum: DISCONNECTED/CONNECTING/etc.
│   ├── IVoiceAgent                     #   Interface all providers implement
│   ├── VoiceAgentConfig                #   Config: apiKey, systemInstruction, etc.
│   ├── VoiceAgentCallbacks             #   Callbacks: onOpen, onClose, onToolCall, etc.
│   ├── ToolDeclaration                 #   Provider-agnostic tool definition
│   └── FunctionCall                    #   Generic function call from model
├── audio-utils.ts                      # PCM encoding/decoding, base64, resampling
├── tool-adapter.ts                     # Convert ToolDeclaration[] to provider formats
│   ├── toGeminiTools()                 #   Gemini FunctionDeclaration format
│   ├── toGrokTools()                   #   Grok/xAI function format
│   ├── toOpenAITools()                 #   OpenAI function format
│   └── fromGeminiTools()              #   Reverse: Gemini → internal format
├── tools.ts                            # FortiGate-specific tool declarations & handlers
│   ├── voiceAgentTools                 #   13 dashboard query tools
│   └── executeToolCall()              #   Tool dispatch with data formatting
├── useVoiceAgent.ts                    # React hook (provider-agnostic)
│   ├── SYSTEM_INSTRUCTION              #   FortiGuard persona definition
│   └── useVoiceAgent()                #   Returns [VoiceAgentState, VoiceAgentActions]
└── providers/                          # Provider implementations
    ├── index.ts                        # Factory: createVoiceAgent(), voice maps
    ├── gemini-client.ts                # GeminiVoiceAgent (Gemini 3.1 Flash Live)
    ├── grok-client.ts                  # GrokVoiceAgent (xAI Realtime)
    └── openai-client.ts                # OpenAIVoiceAgent (OpenAI Realtime)

web/app/components/VoiceAgent/          # React UI components
├── index.tsx                           # Main component (keyboard shortcut 'v')
├── VoiceAgentButton.tsx                # Floating microphone button
├── VoiceAgentPanel.tsx                 # Transcript panel with controls
└── AudioVisualizer.tsx                 # Real-time waveform animation

gemini-voice-agent-export/              # Standalone Gemini-only module
├── index.ts                            # Barrel exports
├── types.ts                            # AgentConfig, AgentCallbacks
├── gemini-client.ts                    # GeminiVoiceAgent (self-contained)
├── audio-utils.ts                      # Audio utilities
└── README.md                           # Integration guide


================================================================================
                        REUSING THIS MODULE
================================================================================

The voice agent has two reuse paths:

1. FULL MULTI-PROVIDER MODULE (web/lib/voice-agent/)
   Copy the entire web/lib/voice-agent/ directory into your project.
   Dependencies: @google/genai, React (for useVoiceAgent hook)

   Steps:
   a. Copy web/lib/voice-agent/ to your project
   b. npm install @google/genai
   c. Replace tools.ts with your own tool declarations
   d. Update SYSTEM_INSTRUCTION in useVoiceAgent.ts with your persona
   e. Use the useVoiceAgent() hook or call createVoiceAgent() directly

2. GEMINI-ONLY STANDALONE (gemini-voice-agent-export/)
   A minimal, self-contained module for Gemini-only projects.
   Dependencies: @google/genai (no React dependency)

   Steps:
   a. Copy gemini-voice-agent-export/ to your project
   b. npm install @google/genai
   c. See gemini-voice-agent-export/README.md for quick start

Both paths give you:
  - Real-time voice conversation
  - Tool/function calling
  - Transcription
  - Interruption handling
  - Configurable persona and voice


================================================================================
                              API REQUIREMENTS
================================================================================

To use the Voice AI Agent, you need:

1. GEMINI API KEY
   - Get from: https://aistudio.google.com/apikey
   - Must have access to Gemini Multimodal Live API
   - Set via environment variable: GEMINI_API_KEY

2. OPTIONAL: ADDITIONAL PROVIDER KEYS
   - Grok: Get from https://console.x.ai/
   - OpenAI: Get from https://platform.openai.com/api-keys

3. BROWSER REQUIREMENTS
   - Microphone permission (getUserMedia API)
   - Web Audio API support
   - WebSocket support
   - HTTPS required for non-localhost (microphone security)

4. SUPPORTED BROWSERS
   - Chrome 80+
   - Firefox 75+
   - Edge 80+
   - Safari 14.1+
   - Note: iOS Safari requires HTTPS

5. NPM DEPENDENCIES
   - @google/genai >= 1.47.0 (required for Gemini 3.1 support)


================================================================================
                         USAGE EXAMPLES
================================================================================

EXAMPLE VOICE COMMANDS:

General Status:
  "How's my network?"
  "Is everything okay?"
  "Give me a status update"

System Health:
  "What's the CPU usage?"
  "How much memory is being used?"
  "How long has the firewall been running?"

SD-WAN / Internet:
  "What's my internet latency?"
  "How's the Starlink connection?"
  "Compare my WAN connections"
  "Is there any packet loss?"

Speed:
  "What's my download speed?"
  "How fast is my upload?"
  "What are my current network speeds?"

Clients:
  "How many devices are connected?"
  "List my WiFi clients"
  "Who's connected to the network?"

Security:
  "Are there any security threats?"
  "What's my security status?"
  "How many threats were blocked?"

Bandwidth:
  "Which device is using the most bandwidth?"
  "What applications are using my network?"
  "Who's the top bandwidth user?"

Dashboard Control:
  "Show me the last 7 days"
  "Change to hourly view"
  "Refresh the dashboard"

Web Search (via Google Search Grounding):
  "What are the latest FortiOS vulnerabilities?"
  "What firmware is recommended for FortiGate 90G?"
  "What is SD-WAN best practice for dual ISP?"


================================================================================
                        OPTIONAL ADVANCED FEATURES
================================================================================

The following Gemini 3.1 features are available but not yet enabled.
They can be added as config options with no major code changes:

SESSION RESUMPTION
  Reconnect and resume after a dropped WebSocket connection.
  Config: sessionResumption: { handle: '<previous_handle>' }

CONTEXT WINDOW COMPRESSION
  Automatically compress old context for long conversations.
  Config: contextWindowCompression: {
    slidingWindow: { targetTokens: 50000 },
    triggerTokens: 80000
  }

TURN COVERAGE CONTROL
  Control what audio the model considers part of a "turn".
  Config (in realtimeInputConfig):
    turnCoverage: 'TURN_INCLUDES_ONLY_ACTIVITY'
    (default is TURN_INCLUDES_AUDIO_ACTIVITY_AND_ALL_VIDEO)

VAD SENSITIVITY
  Adjust voice activity detection sensitivity.
  Config (in realtimeInputConfig.automaticActivityDetection):
    startOfSpeechSensitivity: 'START_SENSITIVITY_LOW'
    silenceDurationMs: 800


================================================================================
                              DEVELOPER
================================================================================

Chris MacFarland
GitHub: @macdad222

================================================================================
