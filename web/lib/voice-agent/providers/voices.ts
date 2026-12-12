import type { VoiceProvider } from '../base-types';

export interface VoiceOption {
  id: string;
  label: string;
}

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
  grok: ['Ara', 'Rex', 'Sal', 'Eve', 'Leo'].map(label => ({ id: label.toLowerCase(), label })),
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

export const DEFAULT_VOICES: Record<VoiceProvider, string> = {
  gemini: 'Kore',
  grok: 'sal',
  openai: 'alloy',
};

// Older installs shared one voice preference across all providers. Preserve
// their original Grok equivalents without rewriting the saved Gemini name.
const legacyGrok = new Map([
  ['charon', 'leo'], ['puck', 'rex'], ['fenrir', 'rex'],
  ['aoede', 'ara'], ['kore', 'sal'], ['alloy', 'sal'],
]);

export function resolveVoice(provider: VoiceProvider, voice?: string): string {
  const name = voice?.trim().toLowerCase() ?? '';
  const selected = PROVIDER_VOICES[provider].find(option => option.id.toLowerCase() === name);
  if (selected) return selected.id;
  return (provider === 'grok' ? legacyGrok.get(name) : undefined) ?? DEFAULT_VOICES[provider];
}
