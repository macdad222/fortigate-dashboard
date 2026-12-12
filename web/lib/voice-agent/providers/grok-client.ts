import { toOpenAITools } from '../tool-adapter';
import { ProviderAgent } from './connection';
import { realtime, type RealtimeEvent } from './realtime';

export class GrokVoiceAgent extends ProviderAgent<RealtimeEvent> {
  constructor() {
    super('grok', (session, config, model) => {
      const format = { type: 'audio/pcm', rate: 24000 };
      return realtime(session, model, token => new WebSocket(
        'wss://api.x.ai/v1/realtime', [`xai-client-secret.${token}`],
      ), {
        instructions: config.systemInstruction,
        voice: config.voiceName || 'Sal',
        turn_detection: { type: 'server_vad' },
        audio: { input: { format }, output: { format } },
        // Voice Agent uses flat realtime function declarations, not chat tools.
        tools: toOpenAITools(config.tools ?? []),
      });
    });
  }
}
