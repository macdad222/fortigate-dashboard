// Main exports
export { GeminiVoiceAgent } from './gemini-client';
export { ConnectionState, type AgentConfig, type AgentCallbacks } from './types';

// Audio utilities (if needed for custom implementations)
export { 
  PCM_SAMPLE_RATE, 
  OUTPUT_SAMPLE_RATE,
  base64ToUint8Array,
  arrayBufferToBase64,
  decodeAudioData,
  createPcmBlob 
} from './audio-utils';

