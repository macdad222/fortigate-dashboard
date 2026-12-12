// Server routes only. Deliberately not re-exported by the browser provider barrel.
import type { AppSettings } from '../../settings';
import type { VoiceProvider } from '../base-types';
import { isVoiceProvider } from './models';
import { resolveVoice } from './voices';

export function voiceKeys(settings: AppSettings): Record<VoiceProvider, string> {
  return {
    gemini: settings.geminiApiKey.trim() || process.env.GEMINI_API_KEY?.trim() || '',
    grok: settings.grokApiKey.trim() || process.env.GROK_API_KEY?.trim() || '',
    openai: settings.openaiApiKey.trim() || process.env.OPENAI_API_KEY?.trim() || '',
  };
}

export function clientVoiceSettings(settings: AppSettings) {
  const keys = voiceKeys(settings);
  const provider = isVoiceProvider(settings.voiceProvider) ? settings.voiceProvider : 'gemini';
  return {
    configured: { gemini: !!keys.gemini, grok: !!keys.grok, openai: !!keys.openai },
    voiceProvider: provider,
    voiceVoice: resolveVoice(provider, settings.voiceVoice),
    enableVoiceAgent: settings.enableVoiceAgent,
  };
}

/** Only the new, narrowly scoped credential may cross the server/client boundary. */
export async function issueVoiceToken(
  provider: VoiceProvider, model: string, key: string, signal: AbortSignal,
): Promise<string> {
  const seconds = 60;
  let token: unknown;
  if (provider === 'gemini') {
    const { GoogleGenAI, Modality } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion: 'v1alpha' } });
    const result = await ai.authTokens.create({
      config: {
        uses: 1,
        newSessionExpireTime: new Date(Date.now() + seconds * 1000).toISOString(),
        expireTime: new Date(Date.now() + 30 * 60_000).toISOString(),
        liveConnectConstraints: { model, config: { responseModalities: [Modality.AUDIO] } },
        // Lock just the constrained fields; allow the client to supply voice and tools.
        lockAdditionalFields: [],
        abortSignal: signal,
      },
    });
    token = result.name;
    if (typeof token !== 'string' || !token.startsWith('auth_tokens/')) {
      throw new Error('Invalid Gemini token');
    }
  } else {
    const openai = provider === 'openai';
    const url = openai
      ? 'https://api.openai.com/v1/realtime/client_secrets'
      : 'https://api.x.ai/v1/realtime/client_secrets';
    const response = await fetch(url, {
      method: 'POST', cache: 'no-store', redirect: 'error', signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(openai
        ? { expires_after: { anchor: 'created_at', seconds }, session: { type: 'realtime', model } }
        : { expires_after: { seconds } }),
    });
    if (!response.ok) throw new Error('Voice credential request failed');
    const result = await response.json();
    token = result.value;
    if (result.expires_at != null && !(result.expires_at * 1000 > Date.now())) {
      throw new Error('Expired voice credential');
    }
  }
  if (typeof token !== 'string' || !token.trim() || token.includes(key)) {
    throw new Error('Invalid voice credential');
  }
  return token;
}
