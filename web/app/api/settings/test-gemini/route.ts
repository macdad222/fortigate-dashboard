import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const { apiKey } = await request.json();

    if (!apiKey) {
      return NextResponse.json(
        { success: false, error: 'API key is required' },
        { status: 400 }
      );
    }

    // Test the Gemini API key by making a simple request
    // We'll use the models list endpoint which is lightweight
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
      {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      }
    );

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      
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
        error: errorData.error?.message || `API request failed with status ${response.status}`,
      });
    }

    const data = await response.json();
    
    // Check if gemini-2.0-flash-exp model is available (used by voice agent)
    const models = data.models || [];
    const hasLiveModel = models.some((m: { name: string }) => 
      m.name.includes('gemini-2.0') || m.name.includes('gemini-1.5')
    );

    return NextResponse.json({
      success: true,
      message: 'API key is valid',
      modelsAvailable: models.length,
      supportsLiveApi: hasLiveModel,
    });
  } catch (error) {
    console.error('Test Gemini API error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    if (errorMessage.includes('fetch')) {
      return NextResponse.json({
        success: false,
        error: 'Network error. Please check your internet connection.',
      });
    }

    return NextResponse.json({
      success: false,
      error: `Test failed: ${errorMessage}`,
    });
  }
}

export const dynamic = 'force-dynamic';

