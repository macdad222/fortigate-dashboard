import { NextRequest, NextResponse } from 'next/server';
import { 
  saveSettings, 
  createUser, 
  isSetupComplete, 
  hasAdminUser,
  AppSettings 
} from '@/lib/settings';
import { setSessionCookie } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    // Don't allow setup if already complete
    if (isSetupComplete()) {
      return NextResponse.json(
        { error: 'Setup has already been completed' },
        { status: 400 }
      );
    }

    const data = await request.json();
    const {
      fortigateHost,
      fortigateApiKey,
      voiceProvider,
      geminiApiKey,
      grokApiKey,
      openaiApiKey,
      enableVoiceAgent,
      enableAuth,
      adminUsername,
      adminPassword,
    } = data;

    // Validate required fields
    if (!fortigateHost || !fortigateApiKey) {
      return NextResponse.json(
        { error: 'FortiGate host and API key are required' },
        { status: 400 }
      );
    }

    // Always require admin credentials (auth is mandatory)
    if (!adminUsername || !adminPassword) {
      return NextResponse.json(
        { error: 'Admin username and password are required' },
        { status: 400 }
      );
    }

    // Check if admin already exists
    if (hasAdminUser()) {
      return NextResponse.json(
        { error: 'An admin user already exists' },
        { status: 400 }
      );
    }

    // Create admin user (always required)
    const user = createUser(adminUsername, adminPassword, 'admin');
    if (!user) {
      return NextResponse.json(
        { error: 'Failed to create admin user. Username may already exist.' },
        { status: 400 }
      );
    }

    // Save settings (auth is always enabled)
    const settings: Partial<AppSettings> = {
      fortigateHost,
      fortigateApiKey,
      voiceProvider: voiceProvider || 'gemini',
      geminiApiKey: geminiApiKey || '',
      grokApiKey: grokApiKey || '',
      openaiApiKey: openaiApiKey || '',
      enableVoiceAgent: enableVoiceAgent !== false,
      enableAuth: true, // Authentication is always required
      enableHttps: false, // Will be configured separately
      setupComplete: true,
    };

    saveSettings(settings);

    // If user was created, set session cookie
    if (user) {
      await setSessionCookie(user);
    }

    return NextResponse.json({
      success: true,
      message: 'Setup completed successfully',
      authEnabled: enableAuth,
    });
  } catch (error) {
    console.error('Setup error:', error);
    return NextResponse.json(
      { error: 'An error occurred during setup' },
      { status: 500 }
    );
  }
}

// Check setup status
export async function GET() {
  try {
    const setupComplete = isSetupComplete();
    const hasAdmin = hasAdminUser();

    return NextResponse.json({
      setupComplete,
      hasAdmin,
    });
  } catch (error) {
    console.error('Setup check error:', error);
    return NextResponse.json(
      { error: 'An error occurred checking setup status' },
      { status: 500 }
    );
  }
}

