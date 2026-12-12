import { NextResponse } from 'next/server';
import { getAllSettings } from '@/lib/settings';
import { clientVoiceSettings } from '@/lib/voice-agent/providers/session.server';

// Force dynamic rendering - don't cache this route
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** Middleware applies the dashboard's access policy. This response contains no credentials. */
export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  try {
    return NextResponse.json(clientVoiceSettings(getAllSettings()), { headers });
  } catch {
    return NextResponse.json({ error: 'Voice settings unavailable' }, { status: 503, headers });
  }
}

