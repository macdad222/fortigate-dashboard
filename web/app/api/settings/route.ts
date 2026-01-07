import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getAllSettings, saveSettings, isSetupComplete, AppSettings } from '@/lib/settings';

// Get settings (mask sensitive values)
export async function GET() {
  try {
    const session = await getSession();
    const settings = getAllSettings();
    
    // If setup is complete and auth is enabled, require authentication
    if (settings.setupComplete && settings.enableAuth && !session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Mask sensitive values for non-admin or unauthenticated users
    const maskedSettings = {
      ...settings,
      fortigateApiKey: settings.fortigateApiKey ? '••••••••' : '',
      geminiApiKey: settings.geminiApiKey ? '••••••••' : '',
      grokApiKey: settings.grokApiKey ? '••••••••' : '',
      openaiApiKey: settings.openaiApiKey ? '••••••••' : '',
    };

    return NextResponse.json(maskedSettings);
  } catch (error) {
    console.error('Get settings error:', error);
    return NextResponse.json(
      { error: 'An error occurred fetching settings' },
      { status: 500 }
    );
  }
}

// Update settings
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    const currentSettings = getAllSettings();
    
    // If setup is complete and auth is enabled, require authentication
    if (currentSettings.setupComplete && currentSettings.enableAuth && !session) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    const updates: Partial<AppSettings> = await request.json();

    // Don't allow changing setupComplete to false once it's true
    if (currentSettings.setupComplete && updates.setupComplete === false) {
      delete updates.setupComplete;
    }

    // If API keys are masked placeholders, don't update them
    if (updates.fortigateApiKey === '••••••••') {
      delete updates.fortigateApiKey;
    }
    if (updates.geminiApiKey === '••••••••') {
      delete updates.geminiApiKey;
    }
    if (updates.grokApiKey === '••••••••') {
      delete updates.grokApiKey;
    }
    if (updates.openaiApiKey === '••••••••') {
      delete updates.openaiApiKey;
    }

    saveSettings(updates);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Save settings error:', error);
    return NextResponse.json(
      { error: 'An error occurred saving settings' },
      { status: 500 }
    );
  }
}

