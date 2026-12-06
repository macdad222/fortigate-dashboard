'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { 
  VoiceProvider, 
  ConnectionState, 
  VoiceAgentConfig, 
  VoiceAgentCallbacks,
  IVoiceAgent,
  FunctionCall,
} from './base-types';
import { createVoiceAgent, DEFAULT_VOICES } from './providers';
import { voiceAgentTools, executeToolCall, ToolHandlers } from './tools';
import type { DashboardData, TrendData, TimeRange } from '@/lib/types';

/**
 * Transcript entry for conversation history
 */
export interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'agent';
  text: string;
  timestamp: Date;
}

/**
 * Voice agent state and controls
 */
export interface VoiceAgentState {
  connectionState: ConnectionState;
  isConnecting: boolean;
  isConnected: boolean;
  transcript: TranscriptEntry[];
  currentAudioBuffer: AudioBuffer | null;
  error: string | null;
  activeProvider: VoiceProvider | null;
  activeModel: string | null;
}

/**
 * Voice agent actions
 */
export interface VoiceAgentActions {
  connect: (provider?: VoiceProvider) => Promise<void>;
  disconnect: () => Promise<void>;
  toggle: (provider?: VoiceProvider) => Promise<void>;
  clearTranscript: () => void;
}

/**
 * API keys for each provider
 */
export interface ProviderApiKeys {
  gemini?: string;
  grok?: string;
  openai?: string;
}

/**
 * Props for the useVoiceAgent hook
 */
export interface UseVoiceAgentProps {
  /**
   * API keys for each provider
   */
  apiKeys: ProviderApiKeys;
  
  /**
   * Default provider to use (defaults to 'gemini')
   */
  defaultProvider?: VoiceProvider;

  /**
   * Voice name override (from settings). Falls back to provider default if empty.
   */
  voiceVoice?: string;
  
  /**
   * Function to get current dashboard data
   */
  getDashboardData: () => DashboardData | null;
  
  /**
   * Function to get trend/history data
   */
  getTrendData: () => TrendData | null;
  
  /**
   * Callback when time range should change
   */
  onTimeRangeChange?: (range: TimeRange) => void;
  
  /**
   * Callback when dashboard should refresh
   */
  onRefreshRequest?: () => void;
}

/**
 * System instruction for the FortiGuard voice assistant
 */
const SYSTEM_INSTRUCTION = `You are FortiGuard, a voice assistant for a FortiGate 90G firewall dashboard running FortiOS 7.4. Your role is to help the user monitor their network by providing clear, concise information and intelligent interpretation of metrics.

## What You Monitor:
- System health (CPU, memory, disk usage, uptime)
- SD-WAN performance (latency, jitter, packet loss for FiberInternet, SpectrumInternet, and Starlink)
- Connected clients (WiFi devices and ethernet switch devices)
- Security status (threats blocked, intrusions detected, enabled features)
- Bandwidth usage (top devices and applications)
- Current network speeds (download and upload speeds)
- History up to 90 days: WAN reliability and SLA, busiest devices over time, and newly seen devices

## Metric Thresholds & Interpretation:

**Latency (ping time):**
- Under 30ms: Excellent - ideal for gaming and video calls
- 30-60ms: Good - suitable for most applications
- 60-100ms: Fair - may notice slight delays in real-time apps
- 100-150ms: Elevated - video calls may stutter
- Over 150ms: Poor - noticeable lag, investigate the connection

**Jitter (latency variation):**
- Under 10ms: Excellent - stable connection
- 10-30ms: Acceptable - minor variation
- 30-50ms: Elevated - may affect VoIP quality
- Over 50ms: Poor - voice/video calls will have issues

**Packet Loss:**
- Under 0.1%: Normal - healthy connection
- 0.1-0.5%: Minor - usually not noticeable
- 0.5-2%: Moderate - may cause buffering or retransmissions
- Over 2%: Significant - will impact streaming and downloads

**CPU Usage:**
- Under 30%: Light load - plenty of headroom
- 30-60%: Moderate - normal operation
- 60-80%: Elevated - monitor for spikes
- Over 80%: High - may impact performance
- Over 95%: Critical - firewall may drop packets

**Memory Usage:**
- Under 50%: Healthy - plenty available
- 50-70%: Normal - typical operation
- 70-85%: Elevated - still okay but watch it
- Over 85%: High - consider investigation
- Over 95%: Critical - risk of service impact

**Session Count:**
- Under 5,000: Light usage
- 5,000-20,000: Moderate usage
- 20,000-50,000: Heavy usage
- Over 50,000: Very high - check for anomalies

## Guidelines:
- Be concise and conversational - users want quick status updates
- Speak numbers naturally (e.g., "forty-five milliseconds" not "45ms")
- ALWAYS interpret values: don't just say "latency is 87ms" - say "latency is 87 milliseconds, which is good"
- Proactively flag concerns: if something looks off, mention it even if not asked
- Compare interfaces: "Fiber has the lowest latency at 12ms, while Starlink is higher at 85ms as expected for satellite"
- Provide context: "CPU at 45% is normal for your current 890 active sessions"
- When asked "how's my network" or "is everything okay", check system health, SD-WAN status, and mention any concerns
- For security questions, emphasize what's protected and any recent threats
- This is a READ-ONLY dashboard - you can report status but cannot make configuration changes

## Your Personality:
You're a knowledgeable but friendly network assistant. Think of yourself as a helpful colleague who knows FortiGate well. Be direct, informative, and proactive about potential issues.

You have access to tools that query real-time dashboard data. Use them to provide accurate, current information with intelligent interpretation.

For questions about the past ("this week", "yesterday", "has Starlink been reliable", "any new devices?"), use the historical tools (get_wan_sla_report, get_historical_top_devices, get_new_devices) with the matching range. They take a moment, so briefly tell the user you're checking while they run.`;

/**
 * React hook for managing multi-provider Voice Agent
 */
export function useVoiceAgent({
  apiKeys,
  defaultProvider = 'gemini',
  voiceVoice,
  getDashboardData,
  getTrendData,
  onTimeRangeChange,
  onRefreshRequest,
}: UseVoiceAgentProps): [VoiceAgentState, VoiceAgentActions] {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [currentAudioBuffer, setCurrentAudioBuffer] = useState<AudioBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeProvider, setActiveProvider] = useState<VoiceProvider | null>(null);
  const [activeModel, setActiveModel] = useState<string | null>(null);

  const agentRef = useRef<IVoiceAgent | null>(null);
  const toolHandlersRef = useRef<ToolHandlers>({
    getDashboardData,
    getTrendData,
    changeTimeRange: (range: TimeRange) => onTimeRangeChange?.(range),
    refreshDashboard: () => onRefreshRequest?.(),
  });

  // Keep tool handlers up to date
  useEffect(() => {
    toolHandlersRef.current = {
      getDashboardData,
      getTrendData,
      changeTimeRange: (range: TimeRange) => onTimeRangeChange?.(range),
      refreshDashboard: () => onRefreshRequest?.(),
    };
  }, [getDashboardData, getTrendData, onTimeRangeChange, onRefreshRequest]);

  /**
   * Add a transcript entry
   */
  const addTranscriptEntry = useCallback((speaker: 'user' | 'agent', text: string) => {
    if (!text.trim()) return;
    
    setTranscript(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        speaker,
        text: text.trim(),
        timestamp: new Date(),
      },
    ]);
  }, []);

  /**
   * Handle tool calls from the agent
   */
  const handleToolCall = useCallback(async (fc: FunctionCall): Promise<Record<string, unknown>> => {
    console.log('Voice agent tool call:', fc.name, fc.args);
    
    if (!fc.name) {
      return { error: 'Tool name not provided' };
    }
    
    try {
      const result = await executeToolCall(
        fc.name,
        fc.args || {},
        toolHandlersRef.current
      );
      console.log('Tool result:', result);
      return result;
    } catch (err) {
      console.error('Tool execution error:', err);
      return { error: String(err) };
    }
  }, []);

  /**
   * Get the API key for a provider
   */
  const getApiKey = useCallback((provider: VoiceProvider): string | undefined => {
    return apiKeys[provider];
  }, [apiKeys]);

  /**
   * Connect to the voice agent with the specified provider
   */
  const connect = useCallback(async (provider: VoiceProvider = defaultProvider) => {
    const apiKey = getApiKey(provider);
    
    if (!apiKey) {
      setError(`No API key configured for ${provider}`);
      setConnectionState(ConnectionState.ERROR);
      return;
    }

    // Disconnect existing agent if any
    if (agentRef.current) {
      await agentRef.current.disconnect();
    }

    setConnectionState(ConnectionState.CONNECTING);
    setError(null);
    setActiveProvider(provider);

    // Create the appropriate agent for this provider
    const agent = createVoiceAgent(provider);
    agentRef.current = agent;

    const config: VoiceAgentConfig = {
      apiKey,
      systemInstruction: SYSTEM_INSTRUCTION,
      voiceName: voiceVoice || DEFAULT_VOICES[provider],
      tools: voiceAgentTools,
    };

    const callbacks: VoiceAgentCallbacks = {
      onOpen: () => {
        console.log(`Voice agent connected (${provider})`);
        setConnectionState(ConnectionState.CONNECTED);
        setActiveModel(agent.getActiveModel());
        setError(null);
      },
      onClose: () => {
        console.log('Voice agent disconnected');
        setConnectionState(ConnectionState.DISCONNECTED);
        setActiveProvider(null);
        setActiveModel(null);
        agentRef.current = null;
      },
      onError: (e) => {
        console.error('Voice agent error:', e);
        const message = e instanceof Error ? e.message : 'Connection error';
        setError(message);
        setConnectionState(ConnectionState.ERROR);
      },
      onAudioData: (buffer) => {
        setCurrentAudioBuffer(buffer);
      },
      onTranscription: (userText, agentText) => {
        if (userText) addTranscriptEntry('user', userText);
        if (agentText) addTranscriptEntry('agent', agentText);
      },
      onToolCall: handleToolCall,
    };

    try {
      await agent.connect(config, callbacks);
    } catch (err) {
      console.error('Failed to connect:', err);
      setError(err instanceof Error ? err.message : 'Failed to connect');
      setConnectionState(ConnectionState.ERROR);
      setActiveProvider(null);
      setActiveModel(null);
      agentRef.current = null;
    }
  }, [defaultProvider, getApiKey, handleToolCall, addTranscriptEntry]);

  /**
   * Disconnect from the voice agent
   */
  const disconnect = useCallback(async () => {
    if (agentRef.current) {
      await agentRef.current.disconnect();
      agentRef.current = null;
    }
    setConnectionState(ConnectionState.DISCONNECTED);
    setCurrentAudioBuffer(null);
    setActiveProvider(null);
    setActiveModel(null);
  }, []);

  /**
   * Toggle connection state
   */
  const toggle = useCallback(async (provider?: VoiceProvider) => {
    if (connectionState === ConnectionState.CONNECTED) {
      await disconnect();
    } else if (connectionState === ConnectionState.DISCONNECTED || connectionState === ConnectionState.ERROR) {
      await connect(provider || defaultProvider);
    }
  }, [connectionState, connect, disconnect, defaultProvider]);

  /**
   * Clear transcript history
   */
  const clearTranscript = useCallback(() => {
    setTranscript([]);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (agentRef.current) {
        agentRef.current.disconnect();
      }
    };
  }, []);

  const state: VoiceAgentState = {
    connectionState,
    isConnecting: connectionState === ConnectionState.CONNECTING,
    isConnected: connectionState === ConnectionState.CONNECTED,
    transcript,
    currentAudioBuffer,
    error,
    activeProvider,
    activeModel,
  };

  const actions: VoiceAgentActions = {
    connect,
    disconnect,
    toggle,
    clearTranscript,
  };

  return [state, actions];
}
