import { toOpenAITools } from '../tool-adapter';
import { ProviderAgent } from './connection';
import { realtime, type RealtimeEvent } from './realtime';

export class OpenAIVoiceAgent extends ProviderAgent<RealtimeEvent> {
  constructor() {
    super('openai', (session, config, model) => {
      const format = { type: 'audio/pcm', rate: 24000 };
      return realtime(session, model, token => new WebSocket(
        `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`,
        ['realtime', `openai-insecure-api-key.${token}`],
      ), {
        type: 'realtime',
        instructions: config.systemInstruction,
        output_modalities: ['audio'],
        audio: {
          input: {
            format,
            transcription: { model: 'whisper-1' },
            turn_detection: { type: 'server_vad', interrupt_response: true, create_response: true },
          },
          output: { format, voice: config.voiceName || 'alloy' },
        },
        tools: toOpenAITools(config.tools ?? []),
      });
    });
  }
}
