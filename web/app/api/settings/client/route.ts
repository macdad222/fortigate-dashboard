import { NextResponse } from 'next/server';
import { getAllSettings, VoiceProviderSetting } from '@/lib/settings';

// Force dynamic rendering - don't cache this route
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Get client-side settings (API keys for direct client use)
 * This endpoint returns sensitive keys that the client needs to make direct API calls
 * (e.g., Gemini, Grok, OpenAI APIs for voice agent)
 */
export async function GET() {
  // Get API keys from env vars as fallbacks
  const envGeminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
  const envGrokKey = process.env.GROK_API_KEY || '';
  const envOpenAIKey = process.env.OPENAI_API_KEY || '';
  
  try {
    const settings = getAllSettings();
    
    // Priority: database settings > env vars
    const geminiKey = settings.geminiApiKey || envGeminiKey;
    const grokKey = settings.grokApiKey || envGrokKey;
    const openaiKey = settings.openaiApiKey || envOpenAIKey;

    return NextResponse.json({
      geminiApiKey: geminiKey,
      grokApiKey: grokKey,
      openaiApiKey: openaiKey,
      voiceProvider: settings.voiceProvider || 'gemini',
      voiceVoice: settings.voiceVoice || '',
      enableVoiceAgent: settings.enableVoiceAgent,
    });
  } catch (error) {
    console.error('Get client settings error:', error);
    // Fallback to env vars
    return NextResponse.json({
      geminiApiKey: envGeminiKey,
      grokApiKey: envGrokKey,
      openaiApiKey: envOpenAIKey,
      voiceProvider: 'gemini' as VoiceProviderSetting,
      voiceVoice: '',
      enableVoiceAgent: true,
    });
  }
}

