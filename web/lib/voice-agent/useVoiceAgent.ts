'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { FunctionCall } from '@google/genai';
import { GeminiVoiceAgent, ConnectionState, AgentConfig, AgentCallbacks } from './index';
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
}

/**
 * Voice agent actions
 */
export interface VoiceAgentActions {
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  toggle: () => Promise<void>;
  clearTranscript: () => void;
}

/**
 * Props for the useVoiceAgent hook
 */
export interface UseVoiceAgentProps {
  apiKey: string;
  getDashboardData: () => DashboardData | null;
  getTrendData: () => TrendData | null;
  onTimeRangeChange?: (range: TimeRange) => void;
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

You have access to tools that query real-time dashboard data. Use them to provide accurate, current information with intelligent interpretation.`;

/**
 * React hook for managing the Gemini Voice Agent
 */
export function useVoiceAgent({
  apiKey,
  getDashboardData,
  getTrendData,
  onTimeRangeChange,
  onRefreshRequest,
}: UseVoiceAgentProps): [VoiceAgentState, VoiceAgentActions] {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [currentAudioBuffer, setCurrentAudioBuffer] = useState<AudioBuffer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const agentRef = useRef<GeminiVoiceAgent | null>(null);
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
      const result = executeToolCall(
        fc.name,
        (fc.args || {}) as Record<string, unknown>,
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
   * Connect to the voice agent
   */
  const connect = useCallback(async () => {
    if (!apiKey) {
      setError('Gemini API key is not configured');
      setConnectionState(ConnectionState.ERROR);
      return;
    }

    if (agentRef.current) {
      await agentRef.current.disconnect();
    }

    setConnectionState(ConnectionState.CONNECTING);
    setError(null);

    const agent = new GeminiVoiceAgent();
    agentRef.current = agent;

    const config: AgentConfig = {
      apiKey,
      systemInstruction: SYSTEM_INSTRUCTION,
      voiceName: 'Kore',
      tools: voiceAgentTools,
    };

    const callbacks: AgentCallbacks = {
      onOpen: () => {
        console.log('Voice agent connected');
        setConnectionState(ConnectionState.CONNECTED);
        setError(null);
      },
      onClose: () => {
        console.log('Voice agent disconnected');
        setConnectionState(ConnectionState.DISCONNECTED);
        agentRef.current = null;
      },
      onError: (e) => {
        console.error('Voice agent error:', e);
        setError(e.message || 'Connection error');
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
      agentRef.current = null;
    }
  }, [apiKey, handleToolCall, addTranscriptEntry]);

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
  }, []);

  /**
   * Toggle connection state
   */
  const toggle = useCallback(async () => {
    if (connectionState === ConnectionState.CONNECTED) {
      await disconnect();
    } else if (connectionState === ConnectionState.DISCONNECTED || connectionState === ConnectionState.ERROR) {
      await connect();
    }
  }, [connectionState, connect, disconnect]);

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
  };

  const actions: VoiceAgentActions = {
    connect,
    disconnect,
    toggle,
    clearTranscript,
  };

  return [state, actions];
}

