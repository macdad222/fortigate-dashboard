import { NextResponse } from 'next/server';
import { getAllSettings } from '@/lib/settings';

// Force dynamic rendering - don't cache this route
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * Get client-side settings (API keys for direct client use)
 * This endpoint returns sensitive keys that the client needs to make direct API calls
 * (e.g., Gemini API for voice agent)
 */
export async function GET() {
  // Get Gemini API key from multiple sources (runtime env vars work in API routes)
  const envGeminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || '';
  
  try {
    const settings = getAllSettings();
    
    // Priority: database settings > GEMINI_API_KEY env var > NEXT_PUBLIC_GEMINI_API_KEY
    const geminiKey = settings.geminiApiKey || envGeminiKey;

    return NextResponse.json({
      geminiApiKey: geminiKey,
      enableVoiceAgent: settings.enableVoiceAgent,
    });
  } catch (error) {
    console.error('Get client settings error:', error);
    // Fallback to env var
    return NextResponse.json({
      geminiApiKey: envGeminiKey,
      enableVoiceAgent: true,
    });
  }
}

