import { createBase64PCM } from '../audio-utils';
import type { VoiceProtocol, VoiceSession } from './connection';

export interface RealtimeEvent {
  type: string;
  session?: { model?: string };
  response?: { status?: string };
  delta?: string;
  transcript?: string;
  call_id?: string;
  name?: string;
  arguments?: string;
}

/** Common Realtime event stream. Authentication and session schemas differ. */
export function realtime(
  session: VoiceSession, model: string, socket: (token: string) => WebSocket, settings: object,
): VoiceProtocol<RealtimeEvent> {
  let generating = false;
  let followUp = false;

  // Tool replies can finish before or after response.done. Only request one
  // continuation, after both generation and all parallel calls have finished.
  function continueTurn() {
    if (!followUp || generating || session.toolsPending) return;
    followUp = false;
    session.responding = true;
    session.send({ type: 'response.create' });
  }

  return {
    socket,
    setup: { type: 'session.update', session: settings },
    ready(message) {
      const actual = message.session?.model;
      // xAI may echo its current alias. Only OpenAI resolves to dated snapshots.
      const alias = model === 'grok-voice-3.0' && actual === 'grok-voice-latest';
      const snapshot = model.startsWith('gpt-') && actual?.startsWith(`${model}-20`);
      if (actual && actual !== model && !alias && !snapshot) {
        throw new Error('Unexpected realtime model');
      }
      return message.type === 'session.updated';
    },
    input: samples => ({ type: 'input_audio_buffer.append', audio: createBase64PCM(samples) }),
    announce(text) {
      session.send({
        type: 'conversation.item.create',
        item: { type: 'message', role: 'user', content: [
          { type: 'input_text', text: `Read this dashboard alert aloud: ${text}` },
        ] },
      });
      session.send({ type: 'response.create' });
    },
    cancel() {
      followUp = false;
      if (generating) session.send({ type: 'response.cancel' });
    },
    receive(message) {
      switch (message.type) {
        case 'input_audio_buffer.speech_started':
          followUp = false;
          session.stopSpeaking(false); // server VAD interrupts generation
          session.listening = true;
          break;
        case 'conversation.item.input_audio_transcription.completed':
          session.inputText = message.transcript ?? '';
          break;
        case 'response.created':
          session.listening = false;
          generating = session.responding = true;
          break;
        case 'response.output_audio.delta':
        case 'response.audio.delta':
          if (message.delta) session.play(message.delta);
          break;
        case 'response.output_audio_transcript.delta':
        case 'response.audio_transcript.delta':
          session.responding = true;
          session.outputText += message.delta ?? '';
          break;
        case 'response.function_call_arguments.done': {
          const { name, call_id: id } = message;
          if (!name || !id) return;
          generating = session.responding = true;
          void session.tool({ name, id, args: JSON.parse(message.arguments || '{}') }, result => {
            session.send({
              type: 'conversation.item.create',
              item: { type: 'function_call_output', call_id: id, output: JSON.stringify(result) },
            });
            followUp = true;
            continueTurn();
          });
          break;
        }
        case 'response.done':
          generating = false;
          if (message.response?.status === 'failed') throw new Error('Realtime response failed');
          if (message.response?.status === 'cancelled') {
            followUp = false;
            session.stopSpeaking(false);
          }
          // A function request isn't the end of the user's answer. Hold its
          // transcript until the continuation, even for a synchronous tool.
          if (followUp || session.toolsPending) {
            session.responding = false;
            continueTurn();
            break;
          }
          // An interrupted response can finish *after* the next speech_started.
          // Preserve the new user's busy state until its response is created.
          session.finishTurn(session.listening);
          continueTurn();
          break;
      }
    },
  };
}
