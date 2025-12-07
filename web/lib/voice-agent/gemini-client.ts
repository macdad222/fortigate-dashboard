import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { createPcmBlob, decodeAudioData, PCM_SAMPLE_RATE, OUTPUT_SAMPLE_RATE, base64ToUint8Array } from './audio-utils';
import { AgentConfig, AgentCallbacks } from './types';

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

  constructor() {
    // Client initialized in connect()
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

    // Connect to Gemini Live API
    this.sessionPromise = this.ai.live.connect({
      model: config.model || 'gemini-2.5-flash-native-audio-preview-09-2025',
      callbacks: {
        onopen: () => {
          console.log('Gemini Live API Connected');
          this.setupAudioInput(stream);
          callbacks.onOpen();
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

