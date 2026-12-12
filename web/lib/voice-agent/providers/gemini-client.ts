import type { LiveServerMessage } from '@google/genai';
import { createPcmBlobForGemini } from '../audio-utils';
import { toGeminiTools } from '../tool-adapter';
import { ProviderAgent } from './connection';

// The v1alpha ephemeral-token endpoint used by @google/genai. Keeping the raw
// socket lets us close a pending handshake before the SDK would return a Session.
const ENDPOINT = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained';

export class GeminiVoiceAgent extends ProviderAgent<LiveServerMessage> {
  constructor() {
    super('gemini', (session, config, model) => {
      const asyncTools = model === 'gemini-4-live';
      const tools = config.tools ?? [];
      const nonBlocking = new Set(tools.filter(t => asyncTools && t.behavior === 'NON_BLOCKING').map(t => t.name));

      return {
        socket(token) {
          if (!token.startsWith('auth_tokens/')) throw new Error('Invalid Live token');
          return new WebSocket(`${ENDPOINT}?access_token=${encodeURIComponent(token)}`);
        },
        setup: {
          setup: {
            model: `models/${model}`,
            generationConfig: {
              responseModalities: ['AUDIO'],
              thinkingConfig: { thinkingLevel: 'MINIMAL' },
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voiceName || 'Kore' } } },
            },
            systemInstruction: { parts: [{ text: config.systemInstruction }] },
            tools: tools.length ? [
              { functionDeclarations: toGeminiTools(tools, { includeBehavior: asyncTools }) },
            ] : undefined,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        },
        ready: message => !!message.setupComplete,
        greet() {
          session.responding = true;
          session.send({ realtimeInput: { text: 'Say hello and briefly introduce yourself.' } });
        },
        announce(text) {
          session.send({ realtimeInput: { text: `Read this dashboard alert aloud: ${text}` } });
        },
        input: samples => ({ realtimeInput: { audio: createPcmBlobForGemini(samples) } }),
        receive(message) {
          if (message.toolCallCancellation?.ids) session.cancelTools(message.toolCallCancellation.ids);
          if (message.voiceActivity?.voiceActivityType === 'ACTIVITY_START' ||
              message.voiceActivityDetectionSignal?.vadSignalType === 'VAD_SIGNAL_TYPE_SOS') {
            session.listening = true;
          }
          for (const call of message.toolCall?.functionCalls ?? []) {
            const { id, name, args } = call;
            if (!name) continue;
            void session.tool({ id, name, args: args ?? {} }, result => {
              session.responding = true;
              session.send({ toolResponse: { functionResponses: [{
                id, name, response: { result },
                scheduling: nonBlocking.has(name) ? 'WHEN_IDLE' : undefined,
              }] } });
            });
          }
          const content = message.serverContent;
          if (!content) return;
          if (content.interrupted) session.stopSpeaking(false);
          if (content.inputTranscription?.text) {
            session.listening = true;
            session.inputText += content.inputTranscription.text;
          }
          if (content.outputTranscription?.text) {
            session.responding = true;
            session.outputText += content.outputTranscription.text;
          }
          for (const part of content.modelTurn?.parts ?? []) {
            if (part.inlineData?.data) session.play(part.inlineData.data);
          }
          if (content.turnComplete) session.finishTurn();
        },
      };
    });
  }
}
