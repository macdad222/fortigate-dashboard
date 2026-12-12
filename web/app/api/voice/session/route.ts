import { NextResponse } from 'next/server';
import { getSessionFromRequest } from '@/lib/auth';
import { getAllSettings } from '@/lib/settings';
import { isVoiceProvider, VOICE_MODELS } from '@/lib/voice-agent/providers/models';
import { issueVoiceToken, voiceKeys } from '@/lib/voice-agent/providers/session.server';

export const dynamic = 'force-dynamic';

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  try {
    // Require a signed session even on installations with public dashboard access.
    if (!await getSessionFromRequest(request)) return reply({ error: 'Sign in to use voice' }, 401);
    const site = request.headers.get('sec-fetch-site');
    if (site && site !== 'same-origin') return reply({ error: 'Same origin required' }, 403);
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return reply({ error: 'JSON required' }, 415);
    }
    const body = await request.json().catch(() => null);
    const provider: unknown = body?.provider;
    if (!isVoiceProvider(provider)) return reply({ error: 'Unsupported voice provider' }, 400);
    const model = body.model ?? VOICE_MODELS[provider][0];
    if (!VOICE_MODELS[provider].includes(model)) return reply({ error: 'Unsupported voice model' }, 400);

    const settings = getAllSettings();
    if (!settings.setupComplete || !settings.enableVoiceAgent) {
      return reply({ error: 'Voice is disabled' }, 403);
    }
    const key = voiceKeys(settings)[provider];
    if (!key) return reply({ error: 'Provider not configured' }, 409);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(8_000)]);
    const token = await issueVoiceToken(provider, model, key, signal);
    return reply({ provider, model, token });
  } catch {
    // Never include upstream errors, request URLs, headers or response bodies.
    return reply({ error: 'Voice session unavailable' }, 502);
  }
}
