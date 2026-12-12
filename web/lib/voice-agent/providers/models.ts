import type { VoiceProvider } from '../base-types';

/** Server allowlist and client attempt order. Never accept endpoint URLs from the client. */
export const VOICE_MODELS: Record<VoiceProvider, readonly string[]> = {
  gemini: ['gemini-4-live', 'gemini-3.1-flash-live-preview'],
  openai: ['gpt-realtime', 'gpt-realtime-mini'],
  // xAI selects the voice model on its dedicated realtime endpoint.
  grok: ['grok-voice-agent'],
};

export function isVoiceProvider(value: unknown): value is VoiceProvider {
  return value === 'gemini' || value === 'openai' || value === 'grok';
}
