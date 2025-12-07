import { FunctionDeclaration, FunctionCall } from '@google/genai';

/**
 * Connection state for the voice agent
 */
export enum ConnectionState {
  DISCONNECTED = 'DISCONNECTED',
  CONNECTING = 'CONNECTING',
  CONNECTED = 'CONNECTED',
  ERROR = 'ERROR',
}

/**
 * Configuration for the Gemini Voice Agent
 */
export interface AgentConfig {
  /**
   * Your Google Gemini API key
   */
  apiKey: string;

  /**
   * The system instruction / persona for the agent.
   * Example: "You are a helpful assistant named Alex."
   */
  systemInstruction: string;

  /**
   * Optional: Gemini model to use. Defaults to 'gemini-2.5-flash-native-audio-preview-09-2025'.
   */
  model?: string;

  /**
   * Optional: Voice configuration for the agent's speech output.
   * Available voices: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede'
   */
  voiceName?: string;

  /**
   * Optional: Array of tool (function) declarations the agent can invoke.
   */
  tools?: FunctionDeclaration[];
}

/**
 * Callbacks for the voice agent lifecycle and events
 */
export interface AgentCallbacks {
  /**
   * Called when the WebSocket connection is established
   */
  onOpen: () => void;

  /**
   * Called when the WebSocket connection is closed
   */
  onClose: (event: CloseEvent) => void;

  /**
   * Called when an error occurs
   */
  onError: (error: ErrorEvent) => void;

  /**
   * Called when audio data is received from the agent (for visualization)
   */
  onAudioData: (audioBuffer: AudioBuffer) => void;

  /**
   * Optional: Called when a turn completes with transcriptions
   */
  onTranscription?: (userTranscript: string, agentTranscript: string) => void;

  /**
   * Optional: Called when the agent invokes a tool.
   * Return the result object to send back to the agent.
   */
  onToolCall?: (functionCall: FunctionCall) => Promise<Record<string, unknown>> | Record<string, unknown>;
}

