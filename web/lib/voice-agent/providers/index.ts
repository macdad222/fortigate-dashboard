/**
 * Voice Agent Provider exports
 */

export { GeminiVoiceAgent } from './gemini-client';
export { GrokVoiceAgent } from './grok-client';
export { OpenAIVoiceAgent } from './openai-client';

import { IVoiceAgent, VoiceProvider } from '../base-types';
import { GeminiVoiceAgent } from './gemini-client';
import { GrokVoiceAgent } from './grok-client';
import { OpenAIVoiceAgent } from './openai-client';

/**
 * Factory function to create a voice agent for the specified provider
 */
export function createVoiceAgent(provider: VoiceProvider): IVoiceAgent {
  switch (provider) {
    case 'gemini':
      return new GeminiVoiceAgent();
    case 'grok':
      return new GrokVoiceAgent();
    case 'openai':
      return new OpenAIVoiceAgent();
    default:
      throw new Error(`Unknown voice provider: ${provider}`);
  }
}

/**
 * Get display info for a provider
 */
export function getProviderInfo(provider: VoiceProvider): { name: string; description: string } {
  switch (provider) {
    case 'gemini':
      return {
        name: 'Google Gemini',
        description: 'Gemini Multimodal Live API',
      };
    case 'grok':
      return {
        name: 'xAI Grok',
        description: 'Grok Realtime Voice API',
      };
    case 'openai':
      return {
        name: 'OpenAI',
        description: 'OpenAI Realtime API',
      };
    default:
      return {
        name: 'Unknown',
        description: 'Unknown provider',
      };
  }
}

/**
 * Voice metadata for UI display
 */
export interface VoiceOption {
  id: string;
  label: string;
}

/**
 * Available voices for each provider
 */
export const PROVIDER_VOICES: Record<VoiceProvider, VoiceOption[]> = {
  gemini: [
    { id: 'Kore', label: 'Kore — Firm female' },
    { id: 'Puck', label: 'Puck — Upbeat male' },
    { id: 'Charon', label: 'Charon — Calm professional male' },
    { id: 'Fenrir', label: 'Fenrir — Energetic male' },
    { id: 'Aoede', label: 'Aoede — Relaxed female' },
    { id: 'Leda', label: 'Leda — Youthful female' },
    { id: 'Orus', label: 'Orus — Firm calm male' },
    { id: 'Zephyr', label: 'Zephyr — Bright female' },
    { id: 'Enceladus', label: 'Enceladus — Breathy male' },
    { id: 'Iapetus', label: 'Iapetus — Clear male' },
    { id: 'Umbriel', label: 'Umbriel — Easy-going male' },
    { id: 'Algieba', label: 'Algieba — Smooth male' },
    { id: 'Despina', label: 'Despina — Smooth female' },
    { id: 'Erinome', label: 'Erinome — Clear female' },
    { id: 'Algenib', label: 'Algenib — Raspy male' },
    { id: 'Rasalgethi', label: 'Rasalgethi — Informative male' },
    { id: 'Laomedeia', label: 'Laomedeia — Upbeat female' },
    { id: 'Achernar', label: 'Achernar — Soft female' },
    { id: 'Alnilam', label: 'Alnilam — Firm male' },
    { id: 'Schedar', label: 'Schedar — Even-toned male' },
    { id: 'Gacrux', label: 'Gacrux — Mature male' },
    { id: 'Pulcherrima', label: 'Pulcherrima — Forward female' },
    { id: 'Achird', label: 'Achird — Friendly male' },
    { id: 'Zubenelgenubi', label: 'Zubenelgenubi — Casual male' },
    { id: 'Vindemiatrix', label: 'Vindemiatrix — Gentle female' },
    { id: 'Sadachbia', label: 'Sadachbia — Lively female' },
    { id: 'Sadaltager', label: 'Sadaltager — Knowledgeable male' },
    { id: 'Sulafat', label: 'Sulafat — Warm female' },
    { id: 'Callirrhoe', label: 'Callirrhoe — Easy-going female' },
    { id: 'Autonoe', label: 'Autonoe — Bright female' },
  ],
  grok: [
    { id: 'Ara', label: 'Ara' },
    { id: 'Rex', label: 'Rex' },
    { id: 'Sal', label: 'Sal' },
    { id: 'Eve', label: 'Eve' },
    { id: 'Leo', label: 'Leo' },
  ],
  openai: [
    { id: 'alloy', label: 'Alloy — Neutral' },
    { id: 'echo', label: 'Echo — Male' },
    { id: 'shimmer', label: 'Shimmer — Female' },
    { id: 'ash', label: 'Ash — Soft male' },
    { id: 'ballad', label: 'Ballad — Warm male' },
    { id: 'coral', label: 'Coral — Warm female' },
    { id: 'sage', label: 'Sage — Androgynous' },
    { id: 'verse', label: 'Verse — Versatile' },
  ],
};

/**
 * Default voice for each provider
 */
export const DEFAULT_VOICES: Record<VoiceProvider, string> = {
  gemini: 'Kore',
  grok: 'Sal',    // Neutral, balanced voice
  openai: 'alloy',
};
