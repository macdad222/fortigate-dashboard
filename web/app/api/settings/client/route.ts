import { NextResponse } from 'next/server';
import { getAllSettings } from '@/lib/settings';

/**
 * Get client-side settings (API keys for direct client use)
 * This endpoint returns sensitive keys that the client needs to make direct API calls
 * (e.g., Gemini API for voice agent)
 */
export async function GET() {
  try {
    const settings = getAllSettings();

    // Only return what the client needs
    return NextResponse.json({
      geminiApiKey: settings.geminiApiKey || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '',
      enableVoiceAgent: settings.enableVoiceAgent,
    });
  } catch (error) {
    console.error('Get client settings error:', error);
    // Fallback to env var
    return NextResponse.json({
      geminiApiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '',
      enableVoiceAgent: true,
    });
  }
}

