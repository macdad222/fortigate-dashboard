/**
 * Gemini Voice Agent — Standalone module for real-time voice AI
 *
 * Usage:
 *   import { GeminiVoiceAgent, AgentConfig, AgentCallbacks } from './gemini-voice-agent';
 *
 * See README.md for full documentation.
 */

export { GeminiVoiceAgent } from './gemini-client';
export { ConnectionState, type AgentConfig, type AgentCallbacks } from './types';

export {
  PCM_SAMPLE_RATE,
  OUTPUT_SAMPLE_RATE,
  base64ToUint8Array,
  arrayBufferToBase64,
  decodeAudioData,
  createPcmBlob,
} from './audio-utils';
