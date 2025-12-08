================================================================================
                    FORTIGATE DASHBOARD - VOICE AI AGENT
                         Technical Documentation
================================================================================

OVERVIEW
--------
The FortiGate Dashboard includes a real-time Voice AI Agent powered by Google's
Gemini Multimodal Live API. This agent allows users to query network status,
check system health, and control the dashboard using natural voice conversation.

The agent is named "FortiGuard" and acts as a knowledgeable network assistant
that can interpret metrics, provide context, and proactively flag concerns.


================================================================================
                              ARCHITECTURE
================================================================================

┌─────────────────────────────────────────────────────────────────────────────┐
│                           USER'S BROWSER                                    │
│                                                                             │
│  ┌───────────────┐    ┌──────────────────┐    ┌────────────────────────┐   │
│  │  Microphone   │───▶│  Web Audio API   │───▶│  GeminiVoiceAgent      │   │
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
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ WebSocket (wss://)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      GOOGLE GEMINI LIVE API                                 │
│                                                                             │
│  Model: gemini-2.5-flash-native-audio-preview                               │
│  Voice: Kore (prebuilt voice)                                               │
│  Modality: Audio input/output with transcription                            │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘


================================================================================
                         GEMINI API DETAILS
================================================================================

MODEL
-----
Name: gemini-2.5-flash-native-audio-preview-09-2025
Type: Multimodal Live (real-time audio streaming)
Capabilities:
  - Real-time audio input processing
  - Natural speech generation
  - Function/tool calling
  - Input and output transcription
  - Interruption handling

CONNECTION
----------
Protocol: WebSocket (wss://)
Library: @google/genai (Google Gen AI SDK for JavaScript)
Authentication: API Key (passed in connection config)

CONFIGURATION
-------------
{
  model: 'gemini-2.5-flash-native-audio-preview-09-2025',
  config: {
    responseModalities: ['AUDIO'],
    tools: [{ functionDeclarations: [...] }],
    systemInstruction: '...',
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: 'Kore'
        }
      }
    },
    inputAudioTranscription: {},
    outputAudioTranscription: {}
  }
}

VOICE OPTIONS
-------------
The agent uses the 'Kore' voice by default. Other available voices include:
  - Puck
  - Charon
  - Kore (default)
  - Fenrir
  - Aoede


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
5. Base64 encoded and sent via WebSocket
6. Gemini processes and returns audio chunks
7. Audio chunks decoded from Base64 to Int16
8. Converted to Float32 AudioBuffer
9. Played through AudioBufferSourceNode
10. Multiple chunks queued for seamless playback


================================================================================
                         FUNCTION TOOLS (MCP)
================================================================================

The Voice Agent has access to 13 tools for querying dashboard data:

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

web/lib/voice-agent/
├── index.ts              # Exports and ConnectionState enum
├── types.ts              # TypeScript interfaces (AgentConfig, AgentCallbacks)
├── gemini-client.ts      # GeminiVoiceAgent class - WebSocket & audio handling
├── audio-utils.ts        # PCM encoding/decoding utilities
├── tools.ts              # Tool declarations and executeToolCall function
└── useVoiceAgent.ts      # React hook for state management

web/app/components/VoiceAgent/
├── index.tsx             # Main VoiceAgent component
├── VoiceAgentButton.tsx  # Floating microphone button
├── VoiceAgentPanel.tsx   # Expandable transcript panel
└── AudioVisualizer.tsx   # Waveform animation component


================================================================================
                              API REQUIREMENTS
================================================================================

To use the Voice AI Agent, you need:

1. GEMINI API KEY
   - Get from: https://makersuite.google.com/app/apikey
   - Must have access to Gemini Multimodal Live API
   - Set via environment variable: GEMINI_API_KEY

2. BROWSER REQUIREMENTS
   - Microphone permission (getUserMedia API)
   - Web Audio API support
   - WebSocket support
   - HTTPS required for non-localhost (microphone security)

3. SUPPORTED BROWSERS
   - Chrome 80+
   - Firefox 75+
   - Edge 80+
   - Safari 14.1+
   - Note: iOS Safari requires HTTPS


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


================================================================================
                              DEVELOPER
================================================================================

Chris MacFarland
GitHub: @macdad222

================================================================================

