/**
 * GeminiVoiceAgent — Standalone client for Google's Gemini 3.1 Flash Live API
 *
 * Handles the full audio pipeline: microphone capture, WebSocket streaming,
 * audio playback, tool/function calling, transcription, and interruptions.
 *
 * Usage:
 *   const agent = new GeminiVoiceAgent();
 *   await agent.connect(config, callbacks);
 *   // ... user speaks, agent responds ...
 *   await agent.disconnect();
 */

import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { createPcmBlob, decodeAudioData, PCM_SAMPLE_RATE, OUTPUT_SAMPLE_RATE, base64ToUint8Array } from './audio-utils';
import { AgentConfig, AgentCallbacks } from './types';

type LiveSession = Awaited<ReturnType<InstanceType<typeof GoogleGenAI>['live']['connect']>>;

const DEFAULT_MODEL = 'gemini-3.1-flash-live-preview';

export class GeminiVoiceAgent {
  private ai: GoogleGenAI | null = null;
  private sessionPromise: Promise<LiveSession> | null = null;
  private inputAudioContext: AudioContext | null = null;
  private outputAudioContext: AudioContext | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private outputNode: GainNode | null = null;
  private nextStartTime: number = 0;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private currentModel: string = DEFAULT_MODEL;

  private currentInputTranscription = '';
  private currentOutputTranscription = '';

  constructor() {}

  /**
   * Returns the model string currently in use.
   */
  public getActiveModel(): string {
    return this.currentModel;
  }

  /**
   * Connect to the Gemini Live API and start the audio pipeline.
   *
   * 1. Initialises the SDK client with the provided API key.
   * 2. Creates input (16 kHz) and output (24 kHz) AudioContexts.
   * 3. Requests microphone access.
   * 4. Opens a WebSocket session to Gemini and begins streaming audio.
   */
  public async connect(config: AgentConfig, callbacks: AgentCallbacks) {
    this.ai = new GoogleGenAI({ apiKey: config.apiKey });

    this.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: PCM_SAMPLE_RATE,
    });
    this.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: OUTPUT_SAMPLE_RATE,
    });

    this.outputNode = this.outputAudioContext.createGain();
    this.outputNode.connect(this.outputAudioContext.destination);

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // Build tools config — omit parameters for declarations with no properties
    // to avoid bad-request errors on Gemini 3.1.
    let toolsConfig: any[] | undefined;
    if (config.tools && config.tools.length > 0) {
      toolsConfig = [{ functionDeclarations: config.tools }, { googleSearch: {} }];
    } else {
      toolsConfig = [{ googleSearch: {} }];
    }

    const model = config.model || DEFAULT_MODEL;
    this.currentModel = model;
    const is31 = model.includes('3.1');

    this.sessionPromise = this.ai.live.connect({
      model,
      callbacks: {
        onopen: () => {
          console.log(`Gemini Live API Connected (${model})`);
          this.setupAudioInput(stream);
          callbacks.onOpen();
        },
        onmessage: async (message: LiveServerMessage) => {
          // --- Tool Calls ---
          if (message.toolCall && callbacks.onToolCall) {
            for (const fc of message.toolCall.functionCalls) {
              try {
                const result = await callbacks.onToolCall(fc);

                this.sessionPromise?.then((session) => {
                  session.sendToolResponse({
                    functionResponses: {
                      id: fc.id,
                      name: fc.name,
                      response: { result },
                    },
                  });
                });
              } catch (error) {
                console.error(`Error executing tool ${fc.name}:`, error);
                this.sessionPromise?.then((session) => {
                  session.sendToolResponse({
                    functionResponses: {
                      id: fc.id,
                      name: fc.name,
                      response: { error: String(error) },
                    },
                  });
                });
              }
            }
          }

          // --- Audio Output ---
          // Gemini 3.1 can send multiple parts (audio + transcript) in one
          // event, so iterate all parts rather than reading just the first.
          const parts = message.serverContent?.modelTurn?.parts;
          if (parts && this.outputAudioContext) {
            for (const part of parts) {
              const base64Audio = part.inlineData?.data;
              if (!base64Audio) continue;

              this.nextStartTime = Math.max(this.nextStartTime, this.outputAudioContext.currentTime);

              try {
                const bytes = base64ToUint8Array(base64Audio);
                const audioBuffer = await decodeAudioData(bytes, this.outputAudioContext, OUTPUT_SAMPLE_RATE);

                const source = this.outputAudioContext.createBufferSource();
                source.buffer = audioBuffer;
                source.connect(this.outputNode!);

                source.addEventListener('ended', () => {
                  this.activeSources.delete(source);
                });

                source.start(this.nextStartTime);
                this.nextStartTime += audioBuffer.duration;
                this.activeSources.add(source);

                callbacks.onAudioData(audioBuffer);
              } catch (e) {
                console.error('Error decoding audio', e);
              }
            }
          }

          // --- Interruption ---
          if (message.serverContent?.interrupted) {
            this.stopAllAudio();
            this.currentOutputTranscription = '';
          }

          // --- Transcription ---
          if (message.serverContent?.outputTranscription?.text) {
            this.currentOutputTranscription += message.serverContent.outputTranscription.text;
          }
          if (message.serverContent?.inputTranscription?.text) {
            this.currentInputTranscription += message.serverContent.inputTranscription.text;
          }

          if (message.serverContent?.turnComplete) {
            if (callbacks.onTranscription) {
              callbacks.onTranscription(this.currentInputTranscription, this.currentOutputTranscription);
            }
            this.currentInputTranscription = '';
            this.currentOutputTranscription = '';
          }
        },
        onclose: (e) => {
          console.log('Gemini Session Closed');
          callbacks.onClose(e);
          this.cleanup();
        },
        onerror: (e) => {
          console.error('Gemini Session Error', e);
          callbacks.onError(e);
          this.cleanup();
        },
      },
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: config.systemInstruction,
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: config.voiceName || 'Kore',
            },
          },
        },
        ...(toolsConfig ? { tools: toolsConfig } : {}),
        ...(is31 ? { thinkingConfig: { thinkingLevel: 'MINIMAL' as any } } : {}),
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    });
  }

  private setupAudioInput(stream: MediaStream) {
    if (!this.inputAudioContext) return;

    this.inputSource = this.inputAudioContext.createMediaStreamSource(stream);
    this.processor = this.inputAudioContext.createScriptProcessor(4096, 1, 1);

    const useAudioField = this.currentModel.includes('3.1');

    this.processor.onaudioprocess = (e) => {
      const inputData = e.inputBuffer.getChannelData(0);
      const pcmBlob = createPcmBlob(inputData);

      this.sessionPromise?.then((session) => {
        if (useAudioField) {
          session.sendRealtimeInput({ audio: pcmBlob });
        } else {
          session.sendRealtimeInput({ media: pcmBlob });
        }
      });
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.inputAudioContext.destination);
  }

  private stopAllAudio() {
    this.activeSources.forEach((source) => {
      try {
        source.stop();
      } catch (e) {}
    });
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.outputAudioContext) {
      this.nextStartTime = this.outputAudioContext.currentTime;
    }
  }

  /**
   * Disconnect from the Gemini Live API and release all resources.
   */
  public async disconnect() {
    if (this.sessionPromise) {
      this.sessionPromise = null;
    }
    this.cleanup();
  }

  private cleanup() {
    this.processor?.disconnect();
    this.inputSource?.disconnect();
    this.inputAudioContext?.close();
    this.outputAudioContext?.close();
    this.stopAllAudio();
    this.sessionPromise = null;
  }
}
