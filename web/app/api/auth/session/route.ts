import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { getAllSettings, isSetupComplete, hasAdminUser } from '@/lib/settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSession();
    const settings = getAllSettings();
    const setupComplete = isSetupComplete();
    const hasAdmin = hasAdminUser();

    return NextResponse.json({
      authenticated: session !== null,
      user: session ? {
        userId: session.userId,
        username: session.username,
        role: session.role,
      } : null,
      setupComplete,
      hasAdmin,
      authEnabled: settings.enableAuth,
    });
  } catch (error) {
    console.error('Session check error:', error);
    return NextResponse.json(
      { error: 'An error occurred checking session' },
      { status: 500 }
    );
  }
}

