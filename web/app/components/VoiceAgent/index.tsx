'use client';

import { useState, useEffect, useCallback } from 'react';
import { VoiceAgentButton } from './VoiceAgentButton';
import { VoiceAgentPanel } from './VoiceAgentPanel';
import { useVoiceAgent } from '@/lib/voice-agent/useVoiceAgent';
import { VoiceProvider } from '@/lib/voice-agent/base-types';
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { DashboardData, TrendData } from '@/lib/types'
import { MonitorNotices } from '../MonitorNotices'
import { useMonitorView, demo, liveData } from '../../useMonitorView'
import { useDeviceNames } from '../../useDeviceNames'

interface Preferences {
  configured: Record<VoiceProvider, boolean>
  voiceProvider: VoiceProvider
  voiceVoice?: string;
  enableVoiceAgent: boolean
}

/**
 * Main Voice Agent component with floating button and expandable panel
 * Supports multiple AI providers: Gemini, Grok, OpenAI
 */
export function VoiceAgent() {
  const client = useQueryClient()
  const { view, setRange, refresh, show, historyQuery, dashboard } = useMonitorView()
  // Subscribe to the chart's existing cache without requesting a second
  // history series. A rolling range is pinned to the last rendered response.
  const { data: history } = useQuery<TrendData>({
    queryKey: ['history', historyQuery], enabled: false,
  })
  const { data: settings } = useQuery<Preferences>({
    queryKey: ['voice-settings'],
    queryFn: async () => {
      const response = await fetch('/api/settings/client')
      if (!response.ok) throw new Error('Voice settings unavailable')
      return response.json()
    },
  })
  const defaultProvider = settings?.voiceProvider || 'gemini'
  const enabled = !!settings?.enableVoiceAgent && !!settings.configured[defaultProvider] && !demo
  const named = useDeviceNames(enabled)
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  const [state, actions] = useVoiceAgent({
    defaultProvider,
    voiceVoice: settings?.voiceVoice,
    view: dashboard && history?.window ? { ...view, ...history.window, fixed: !!view.start } : view, show,
    bandwidthChart: dashboard ? history?.bandwidthChart ?? null : undefined,
    getDashboardData: () => {
      const data = client.getQueryData<DashboardData>(['dashboard'])
      return data ? { ...data, wifiClients: data.wifiClients.map(named), topDevices: data.topDevices.map(named) } : null
    },
    onTimeRangeChange: setRange,
    onRefreshRequest: refresh,
  });

  useQuery({
    queryKey: ['dashboard'], queryFn: () => liveData(),
    enabled: enabled && (state.isConnected || state.isConnecting),
    refetchInterval: 30000,
  })

  useEffect(() => {
    if (state.isConnected || state.error) setIsPanelOpen(true)
  }, [state.isConnected, state.error])
  useEffect(() => {
    if (!enabled && (state.isConnected || state.isConnecting)) void actions.disconnect()
  }, [enabled, state.isConnected, state.isConnecting, actions.disconnect])

  // Keyboard shortcut: V to toggle voice agent
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!enabled || e.repeat || (e.target instanceof HTMLElement && e.target.isContentEditable)) return
      // Don't trigger if user is typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      if (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        actions.toggle();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [actions, enabled]);

  const handleButtonClick = useCallback(() => {
    actions.toggle();
  }, [actions]);

  const handlePanelToggle = useCallback(() => {
    setIsPanelOpen((prev) => !prev);
  }, []);

  const handlePanelClose = useCallback(() => {
    setIsPanelOpen(false);
  }, []);

  return (
    <>
      <MonitorNotices demo={demo} connected={state.isConnected && !state.muted} announce={actions.announce} />
      {enabled && <>
      <VoiceAgentButton
        connectionState={state.connectionState}
        onClick={handleButtonClick}
        onPanelToggle={handlePanelToggle}
        isPanelOpen={isPanelOpen}
      />
      <VoiceAgentPanel
        isOpen={isPanelOpen}
        onClose={handlePanelClose}
        connectionState={state.connectionState}
        transcript={state.transcript}
        currentAudioBuffer={state.currentAudioBuffer}
        error={state.error}
        activeProvider={state.activeProvider}
        activeModel={state.activeModel}
        muted={state.muted}
        onToggleMute={actions.toggleMute}
        onStopSpeaking={actions.stopSpeaking}
        onClearTranscript={actions.clearTranscript}
      />
      </>}
    </>
  );
}

export { VoiceAgentButton } from './VoiceAgentButton';
export { VoiceAgentPanel } from './VoiceAgentPanel';
export { AudioVisualizer } from './AudioVisualizer';

