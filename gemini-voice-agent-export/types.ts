import { FunctionDeclaration, FunctionCall } from '@google/genai';

/**
 * Connection state for the voice agent.
 */
export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR',
}

/**
 * Configuration for the Gemini Voice Agent.
 *
 * At minimum you need an `apiKey` and `systemInstruction`. Everything else
 * has sensible defaults for Gemini 3.1 Flash Live.
 */
export interface AgentConfig {
  /** Your Google Gemini API key. */
  apiKey: string;

  /**
   * The system instruction / persona for the agent.
   * This is the "personality prompt" that shapes how the agent responds.
   * Example: "You are a helpful assistant named Alex."
   */
  systemInstruction: string;

  /**
   * Gemini model to use. Defaults to `gemini-3.1-flash-live-preview`.
   * For lower-latency fallback: `gemini-2.5-flash-preview-native-audio-dialog`.
   */
  model?: string;

  /**
   * Voice for the agent's speech output.
   * Available voices: 'Puck', 'Charon', 'Kore' (default), 'Fenrir', 'Aoede'.
   */
  voiceName?: string;

  /**
   * Tool (function) declarations the agent can invoke during conversation.
   * Uses the Gemini SDK `FunctionDeclaration` type directly.
   *
   * Note for Gemini 3.1: Functions with no parameters should omit the
   * `parameters` field entirely rather than providing an empty object.
   */
  tools?: FunctionDeclaration[];
}

/**
 * Callbacks for the voice agent lifecycle and events.
 *
 * `onOpen`, `onClose`, `onError`, and `onAudioData` are required.
 * `onTranscription` and `onToolCall` are optional but recommended.
 */
export interface AgentCallbacks {
  /** Called when the WebSocket connection is established and audio streaming begins. */
  onOpen: () => void;

  /** Called when the WebSocket connection is closed. */
  onClose: (event: CloseEvent) => void;

  /** Called when an error occurs (connection failure, WebSocket error, etc.). */
  onError: (error: ErrorEvent) => void;

  /** Called with each decoded audio buffer from the agent — use for waveform visualization. */
  onAudioData: (audioBuffer: AudioBuffer) => void;

  /**
   * Called when a conversational turn completes, with accumulated transcripts
   * for both the user's speech and the agent's response.
   */
  onTranscription?: (userTranscript: string, agentTranscript: string) => void;

  /**
   * Called when the agent wants to invoke a tool. Return the result object
   * and it will be sent back to the model to continue the conversation.
   *
   * Function calling in Gemini 3.1 is synchronous — the model waits for
   * your response before generating further output.
   */
  onToolCall?: (functionCall: FunctionCall) => Promise<Record<string, unknown>> | Record<string, unknown>;
}
