'use client';

import { Mic, MicOff, Loader2 } from 'lucide-react';
import { ConnectionState } from '@/lib/voice-agent';

interface VoiceAgentButtonProps {
  connectionState: ConnectionState;
  onClick: () => void;
  onPanelToggle: () => void;
  isPanelOpen: boolean;
}

/**
 * Floating circular button to activate/deactivate the voice agent
 */
export function VoiceAgentButton({
  connectionState,
  onClick,
  onPanelToggle,
  isPanelOpen,
}: VoiceAgentButtonProps) {
  const isConnected = connectionState === ConnectionState.CONNECTED;
  const isConnecting = connectionState === ConnectionState.CONNECTING;
  const hasError = connectionState === ConnectionState.ERROR;

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-center gap-2">
      {/* Main button */}
      <button
        onClick={onClick}
        disabled={isConnecting}
        className={`
          relative w-14 h-14 rounded-full flex items-center justify-center
          transition-all duration-300 ease-out
          ${isConnected
            ? 'bg-cyber-cyan text-navy-900 shadow-lg shadow-cyber-cyan/40'
            : hasError
            ? 'bg-cyber-red/20 text-cyber-red border-2 border-cyber-red/50'
            : 'bg-navy-700 text-white border border-navy-600 hover:border-cyber-cyan/50 hover:bg-navy-600'
          }
          ${isConnecting ? 'cursor-wait' : 'cursor-pointer'}
          disabled:opacity-70
        `}
        style={{
          boxShadow: isConnected
            ? '0 0 30px rgba(0, 212, 255, 0.5), 0 0 60px rgba(0, 212, 255, 0.2)'
            : undefined,
        }}
        title={
          isConnected
            ? 'Click to disconnect'
            : isConnecting
            ? 'Connecting...'
            : 'Click to start voice assistant'
        }
      >
        {/* Pulsing ring when connected */}
        {isConnected && (
          <>
            <span className="absolute inset-0 rounded-full bg-cyber-cyan/30 animate-ping" />
            <span className="absolute inset-[-4px] rounded-full border-2 border-cyber-cyan/50 animate-pulse" />
          </>
        )}

        {/* Icon */}
        {isConnecting ? (
          <Loader2 className="w-6 h-6 animate-spin" />
        ) : isConnected ? (
          <Mic className="w-6 h-6 relative z-10" />
        ) : (
          <MicOff className="w-6 h-6" />
        )}
      </button>

      {/* Panel toggle indicator (only when connected) */}
      {(isConnected || isPanelOpen) && (
        <button
          onClick={onPanelToggle}
          className={`
            text-[10px] px-2 py-1 rounded-full transition-all
            ${isPanelOpen
              ? 'bg-cyber-cyan/20 text-cyber-cyan'
              : 'bg-navy-700/80 text-slate-400 hover:text-white'
            }
          `}
        >
          {isPanelOpen ? 'Hide' : 'Show'} transcript
        </button>
      )}
    </div>
  );
}

