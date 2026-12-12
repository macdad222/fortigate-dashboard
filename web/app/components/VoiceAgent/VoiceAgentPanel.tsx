'use client';

import { useRef, useEffect } from 'react';
import Link from 'next/link'
import { X, Trash2, AlertCircle } from 'lucide-react';
import { AudioVisualizer } from './AudioVisualizer';
import { ConnectionState, VoiceProvider } from '@/lib/voice-agent';
import type { TranscriptEntry } from '@/lib/voice-agent/useVoiceAgent';
import { bandwidthLink } from '@/lib/bandwidth'

const PROVIDER_LABELS: Record<VoiceProvider, string> = {
  gemini: 'Gemini',
  grok: 'Grok',
  openai: 'OpenAI',
};

interface VoiceAgentPanelProps {
  isOpen: boolean;
  onClose: () => void;
  connectionState: ConnectionState;
  transcript: TranscriptEntry[];
  currentAudioBuffer: AudioBuffer | null;
  error: string | null;
  activeProvider?: VoiceProvider | null;
  activeModel?: string | null;
  onClearTranscript: () => void;
  muted: boolean
  onToggleMute: () => void
  onStopSpeaking: () => void
}

/**
 * Expandable panel showing voice agent status and conversation transcript
 */
export function VoiceAgentPanel({
  isOpen,
  onClose,
  connectionState,
  transcript,
  currentAudioBuffer,
  error,
  activeProvider,
  activeModel,
  onClearTranscript,
  muted, onToggleMute, onStopSpeaking,
}: VoiceAgentPanelProps) {
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom when new transcript entries arrive
  useEffect(() => {
    if (transcriptEndRef.current) {
      transcriptEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcript]);

  if (!isOpen) return null;

  const isConnected = connectionState === ConnectionState.CONNECTED;
  const isConnecting = connectionState === ConnectionState.CONNECTING;

  return (
    <div
      className="fixed bottom-24 right-6 w-80 max-h-[60vh] bg-navy-800/95 backdrop-blur-xl border border-navy-600 rounded-2xl shadow-2xl overflow-hidden z-50 animate-in slide-in-from-bottom-4 duration-300"
      style={{
        boxShadow: isConnected 
          ? '0 0 40px rgba(0, 212, 255, 0.15), 0 20px 40px rgba(0, 0, 0, 0.4)'
          : '0 20px 40px rgba(0, 0, 0, 0.4)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-navy-600 bg-navy-900/50">
        <div className="flex items-center gap-3">
          <div
            className={`w-2.5 h-2.5 rounded-full ${
              isConnected
                ? 'bg-cyber-green status-online'
                : isConnecting
                ? 'bg-cyber-yellow animate-pulse'
                : error
                ? 'bg-cyber-red'
                : 'bg-slate-500'
            }`}
          />
          <span className="text-sm font-medium text-white">
            {isConnected
              ? 'FortiGuard Active'
              : isConnecting
              ? 'Connecting...'
              : error
              ? 'Connection Error'
              : 'FortiGuard Voice'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {transcript.length > 0 && (
            <button
              onClick={onClearTranscript}
              className="p-1.5 hover:bg-navy-700 rounded-lg transition-colors text-slate-400 hover:text-white"
              title="Clear transcript"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Minimize voice panel"
            className="p-1.5 hover:bg-navy-700 rounded-lg transition-colors text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Audio Visualizer */}
      {isConnected && (
        <div className="px-4 py-3 border-b border-navy-700/50 flex justify-center bg-navy-900/30">
          <AudioVisualizer
            audioBuffer={currentAudioBuffer}
            isActive={isConnected}
            width={240}
            height={48}
            barCount={20}
          />
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="px-4 py-3 bg-cyber-red/10 border-b border-cyber-red/20 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-cyber-red flex-shrink-0" />
          <p className="text-xs text-cyber-red">{error}</p>
        </div>
      )}

      {/* Transcript */}
      <div className="flex-1 overflow-y-auto max-h-[40vh] p-4 space-y-3">
        {transcript.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-slate-500 text-sm">
              {isConnected
                ? 'Listening... Say something!'
                : 'Click the microphone to start'}
            </p>
            {isConnected && (
              <p className="text-slate-600 text-xs mt-2">
                Try: "What's the system status?" or "How many devices are connected?"
              </p>
            )}
          </div>
        ) : (
          transcript.map((entry) => (
            <div
              key={entry.id}
              className={`flex ${entry.speaker === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] px-3 py-2 rounded-xl text-sm ${
                  entry.speaker === 'user'
                    ? 'bg-cyber-cyan/20 text-cyber-cyan rounded-br-sm'
                    : 'bg-navy-700 text-slate-200 rounded-bl-sm'
                }`}
              >
                {entry.text}
                {entry.evidence?.map((item, index) => (
                  <details key={index} className="mt-2 text-xs text-slate-300">
                    <summary className="cursor-pointer text-cyber-cyan">{item.source}</summary>
                    <p>{new Date(item.start).toLocaleString()} – {new Date(item.end).toLocaleString()}</p>
                    <p>{item.summary}</p>
                    <p>{item.coverage}</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      <Link href={item.href} className="underline">Show chart</Link>
                      {Object.entries(item.targets ?? {}).map(([key, target]) => target && (
                        <Link key={key} href={bandwidthLink(target)} className="underline capitalize">
                          {key.replace('_', ' ')}
                        </Link>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>

      {/* Footer hint */}
      {isConnected && (
        <div className="px-4 py-2 border-t border-navy-700/50 bg-navy-900/30">
          <div className="flex justify-between text-xs text-cyber-cyan">
            <button aria-pressed={muted} onClick={onToggleMute}>{muted ? 'Unmute mic' : 'Mute mic'}</button>
            <button onClick={onStopSpeaking}>Stop speaking</button>
          </div>
          <p className="mt-1 text-xs text-slate-400">{activeProvider && PROVIDER_LABELS[activeProvider]} · {activeModel}</p>
        </div>
      )}
    </div>
  );
}

