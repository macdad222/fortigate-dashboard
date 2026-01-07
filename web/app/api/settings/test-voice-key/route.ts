import { NextRequest, NextResponse } from 'next/server';

type VoiceProvider = 'gemini' | 'grok' | 'openai';

export async function POST(request: NextRequest) {
  try {
    const { provider, apiKey } = await request.json();

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'API key is required' },
        { status: 400 }
      );
    }

    if (!provider || !['gemini', 'grok', 'openai'].includes(provider)) {
      return NextResponse.json(
        { success: false, error: 'Valid provider is required (gemini, grok, or openai)' },
        { status: 400 }
      );
    }

    switch (provider as VoiceProvider) {
      case 'gemini':
        return await testGeminiKey(apiKey);
      case 'grok':
        return await testGrokKey(apiKey);
      case 'openai':
        return await testOpenAIKey(apiKey);
      default:
        return NextResponse.json({
          success: false,
          error: 'Unknown provider',
        });
    }
  } catch (error) {
    console.error('Test voice API key error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({
      success: false,
      error: `Test failed: ${errorMessage}`,
    });
  }
}

async function testGeminiKey(apiKey: string) {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
      {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      }
    );

    if (!response.ok) {
      if (response.status === 400 || response.status === 403) {
        return NextResponse.json({
          success: false,
          error: 'Invalid API key. Please check your key and try again.',
        });
      }
      if (response.status === 429) {
        return NextResponse.json({
          success: false,
          error: 'Rate limit exceeded. Please try again in a moment.',
        });
      }
      return NextResponse.json({
        success: false,
        error: `API request failed with status ${response.status}`,
      });
    }

    const data = await response.json();
    const models = data.models || [];

    return NextResponse.json({
      success: true,
      message: 'Gemini API key is valid',
      modelsAvailable: models.length,
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: 'Failed to validate Gemini API key',
    });
  }
}

async function testGrokKey(apiKey: string) {
  try {
    // Test xAI Grok API by listing models
    const response = await fetch('https://api.x.ai/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return NextResponse.json({
          success: false,
          error: 'Invalid API key. Please check your xAI API key and try again.',
        });
      }
      if (response.status === 429) {
        return NextResponse.json({
          success: false,
          error: 'Rate limit exceeded. Please try again in a moment.',
        });
      }
      return NextResponse.json({
        success: false,
        error: `API request failed with status ${response.status}`,
      });
    }

    const data = await response.json();
    const models = data.data || data.models || [];

    return NextResponse.json({
      success: true,
      message: 'Grok API key is valid',
      modelsAvailable: Array.isArray(models) ? models.length : undefined,
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: 'Failed to validate Grok API key',
    });
  }
}

async function testOpenAIKey(apiKey: string) {
  try {
    // Test OpenAI API by listing models
    const response = await fetch('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return NextResponse.json({
          success: false,
          error: 'Invalid API key. Please check your OpenAI API key and try again.',
        });
      }
      if (response.status === 429) {
        return NextResponse.json({
          success: false,
          error: 'Rate limit exceeded. Please try again in a moment.',
        });
      }
      return NextResponse.json({
        success: false,
        error: `API request failed with status ${response.status}`,
      });
    }

    const data = await response.json();
    const models = data.data || [];
    
    // Check if realtime models are available
    const hasRealtimeModel = models.some((m: { id: string }) => 
      m.id.includes('realtime') || m.id.includes('gpt-4o')
    );

    return NextResponse.json({
      success: true,
      message: 'OpenAI API key is valid',
      modelsAvailable: models.length,
      supportsRealtime: hasRealtimeModel,
    });
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: 'Failed to validate OpenAI API key',
    });
  }
}

export const dynamic = 'force-dynamic';
