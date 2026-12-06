'use client';

import { useState, useEffect, useCallback } from 'react';
import { VoiceAgentButton } from './VoiceAgentButton';
import { VoiceAgentPanel } from './VoiceAgentPanel';
import { useVoiceAgent, type ProviderApiKeys } from '@/lib/voice-agent/useVoiceAgent';
import { VoiceProvider } from '@/lib/voice-agent/base-types';
import type { DashboardData, TrendData, TimeRange } from '@/lib/types';

interface VoiceAgentProps {
  apiKeys: ProviderApiKeys;
  defaultProvider?: VoiceProvider;
  voiceVoice?: string;
  getDashboardData: () => DashboardData | null;
  getTrendData: () => TrendData | null;
  onTimeRangeChange?: (range: TimeRange) => void;
  onRefreshRequest?: () => void;
}

/**
 * Main Voice Agent component with floating button and expandable panel
 * Supports multiple AI providers: Gemini, Grok, OpenAI
 */
export function VoiceAgent({
  apiKeys,
  defaultProvider = 'gemini',
  voiceVoice,
  getDashboardData,
  getTrendData,
  onTimeRangeChange,
  onRefreshRequest,
}: VoiceAgentProps) {
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  const [state, actions] = useVoiceAgent({
    apiKeys,
    defaultProvider,
    voiceVoice,
    getDashboardData,
    getTrendData,
    onTimeRangeChange,
    onRefreshRequest,
  });

  // Auto-open panel when connected
  useEffect(() => {
    if (state.isConnected && !isPanelOpen) {
      setIsPanelOpen(true);
    }
  }, [state.isConnected, isPanelOpen]);

  // Keyboard shortcut: V to toggle voice agent
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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
  }, [actions]);

  const handleButtonClick = useCallback(() => {
    actions.toggle();
  }, [actions]);

  const handlePanelToggle = useCallback(() => {
    setIsPanelOpen((prev) => !prev);
  }, []);

  const handlePanelClose = useCallback(() => {
    setIsPanelOpen(false);
  }, []);

  // Don't render if no API key for the default provider
  const hasApiKey = apiKeys[defaultProvider];
  if (!hasApiKey) {
    return null;
  }

  return (
    <>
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
        onClearTranscript={actions.clearTranscript}
      />
    </>
  );
}

export { VoiceAgentButton } from './VoiceAgentButton';
export { VoiceAgentPanel } from './VoiceAgentPanel';
export { AudioVisualizer } from './AudioVisualizer';

