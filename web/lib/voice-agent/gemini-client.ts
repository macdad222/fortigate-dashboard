import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { createPcmBlob, decodeAudioData, PCM_SAMPLE_RATE, OUTPUT_SAMPLE_RATE, base64ToUint8Array } from './audio-utils';
import { AgentConfig, AgentCallbacks } from './types';

// Model configuration with fallback
const PRIMARY_MODEL = 'gemini-2.5-flash-native-audio-latest';
const FALLBACK_MODEL = 'gemini-2.0-flash-exp';

// Infer the session type from the connect method since it's not exported directly
type LiveSession = Awaited<ReturnType<InstanceType<typeof GoogleGenAI>['live']['connect']>>;

/**
 * GeminiVoiceAgent - A reusable client for Google's Gemini Multimodal Live API
 * 
 * This class handles:
 * - WebSocket connection to Gemini Live API
 * - Real-time audio input from microphone
 * - Audio output playback with interruption handling
 * - Tool/function calling
 * - Transcription events
 */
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
  
  // Transcription state
  private currentInputTranscription = '';
  private currentOutputTranscription = '';
  
  // Track which model is being used
  private currentModel: string = PRIMARY_MODEL;

  constructor() {
    // Client initialized in connect()
  }
  
  /**
   * Get the currently active model name
   */
  public getActiveModel(): string {
    return this.currentModel;
  }

  /**
   * Connect to the Gemini Live API and start the audio pipeline
   */
  public async connect(config: AgentConfig, callbacks: AgentCallbacks) {
    // Initialize the Gemini client
    this.ai = new GoogleGenAI({ apiKey: config.apiKey });

    // Set up audio contexts
    this.inputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: PCM_SAMPLE_RATE,
    });
    this.outputAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)({
      sampleRate: OUTPUT_SAMPLE_RATE,
    });
    
    this.outputNode = this.outputAudioContext.createGain();
    this.outputNode.connect(this.outputAudioContext.destination);

    // Request microphone access
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

    // Build tools configuration if provided
    const toolsConfig = config.tools && config.tools.length > 0 
      ? [{ functionDeclarations: config.tools }] 
      : undefined;

    // Determine which model to use (config override or default primary model)
    const modelToUse = config.model || PRIMARY_MODEL;
    
    // Try to connect with primary model, fall back if needed
    try {
      await this.connectToModel(modelToUse, config, callbacks, stream, toolsConfig);
      this.currentModel = modelToUse;
      console.log(`✓ Connected using model: ${this.currentModel}`);
    } catch (primaryError) {
      console.warn(`⚠ Failed to connect with ${modelToUse}, trying fallback model ${FALLBACK_MODEL}...`, primaryError);
      
      // Only try fallback if we're not already using it
      if (modelToUse !== FALLBACK_MODEL) {
        try {
          await this.connectToModel(FALLBACK_MODEL, config, callbacks, stream, toolsConfig);
          this.currentModel = FALLBACK_MODEL;
          console.log(`✓ Connected using fallback model: ${this.currentModel}`);
        } catch (fallbackError) {
          console.error('✗ Both primary and fallback models failed:', fallbackError);
          throw new Error(`Failed to connect to Gemini Live API. Primary (${modelToUse}) and fallback (${FALLBACK_MODEL}) models both failed.`);
        }
      } else {
        throw primaryError;
      }
    }
  }

  /**
   * Helper method to connect to a specific model
   * Returns a promise that resolves when connected or rejects on error
   */
  private connectToModel(
    model: string,
    config: AgentConfig,
    callbacks: AgentCallbacks,
    stream: MediaStream,
    toolsConfig: any
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      let connectionTimeout: ReturnType<typeof setTimeout>;
      let hasResolved = false;
      
      // Set a timeout for connection
      connectionTimeout = setTimeout(() => {
        if (!hasResolved) {
          hasResolved = true;
          reject(new Error(`Connection timeout for model ${model}`));
        }
      }, 10000); // 10 second timeout
      
      console.log(`Attempting to connect to model: ${model}`);
      
      this.sessionPromise = this.ai!.live.connect({
        model,
        callbacks: {
          onopen: () => {
            if (hasResolved) return;
            hasResolved = true;
            clearTimeout(connectionTimeout);
            console.log(`Gemini Live API Connected (${model})`);
            this.setupAudioInput(stream);
            callbacks.onOpen();
            resolve();
          },
          onmessage: async (message: LiveServerMessage) => {
            // Handle Tool Calls
            if (message.toolCall && message.toolCall.functionCalls && callbacks.onToolCall) {
              console.log('Tool call received:', message.toolCall);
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

            // Handle Audio Output
            const parts = message.serverContent?.modelTurn?.parts;
            const base64Audio = parts?.[0]?.inlineData?.data;
            if (base64Audio && this.outputAudioContext) {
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
                 
                 // Callback for visualizer
                 callbacks.onAudioData(audioBuffer);

              } catch (e) {
                console.error("Error decoding audio", e);
              }
            }

            // Handle Interruption
            if (message.serverContent?.interrupted) {
              this.stopAllAudio();
              this.currentOutputTranscription = '';
            }

            // Handle Transcription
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
            console.log('Session Closed');
            callbacks.onClose(e);
            this.cleanup();
          },
          onerror: (e) => {
            console.error('Session Error', e);
            if (!hasResolved) {
              hasResolved = true;
              clearTimeout(connectionTimeout);
              reject(e);
            }
            callbacks.onError(e);
            this.cleanup();
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          tools: toolsConfig,
          systemInstruction: config.systemInstruction,
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: config.voiceName || 'Kore'
              }
            }
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        }
      });
    });
  }

  private setupAudioInput(stream: MediaStream) {
    if (!this.inputAudioContext) return;
    
    this.inputSource = this.inputAudioContext.createMediaStreamSource(stream);
    this.processor = this.inputAudioContext.createScriptProcessor(4096, 1, 1);
    
    this.processor.onaudioprocess = (e) => {
      const inputData = e.inputBuffer.getChannelData(0);
      const pcmBlob = createPcmBlob(inputData);
      
      this.sessionPromise?.then((session) => {
        session.sendRealtimeInput({ media: pcmBlob });
      });
    };

    this.inputSource.connect(this.processor);
    this.processor.connect(this.inputAudioContext.destination);
  }

  private stopAllAudio() {
    this.activeSources.forEach(source => {
      try { source.stop(); } catch(e) {}
    });
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.outputAudioContext) {
        this.nextStartTime = this.outputAudioContext.currentTime;
    }
  }

  /**
   * Disconnect from the Gemini Live API and clean up resources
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

