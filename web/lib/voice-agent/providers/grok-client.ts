import { toOpenAITools } from '../tool-adapter';
import { ProviderAgent } from './connection';
import { realtime, type RealtimeEvent } from './realtime';
import { resolveVoice } from './voices';

export class GrokVoiceAgent extends ProviderAgent<RealtimeEvent> {
  constructor() {
    super('grok', (session, config, model) => {
      const format = { type: 'audio/pcm', rate: 24000 };
      return realtime(session, model, token => new WebSocket(
        `wss://api.x.ai/v1/realtime?model=${encodeURIComponent(model)}`, [`xai-client-secret.${token}`],
      ), {
        instructions: config.systemInstruction,
        voice: resolveVoice('grok', config.voiceName),
        turn_detection: { type: 'server_vad' },
        audio: { input: { format }, output: { format } },
        // Voice Agent uses flat realtime function declarations, not chat tools.
        tools: toOpenAITools(config.tools ?? []),
      });
    });
  }
}
