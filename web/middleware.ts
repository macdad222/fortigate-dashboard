import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Routes that don't require authentication. /api/collect checks COLLECTOR_SECRET_KEY itself.
// Setup-time routes (e.g. /api/settings/test-connection) are reachable until setup completes.
const PUBLIC_ROUTES = ['/login', '/setup', '/api/auth', '/api/setup', '/api/collect'];

// Routes that should bypass all middleware checks
const BYPASS_ROUTES = ['/api/auth/session', '/_next', '/favicon.ico'];

function rejectUnauthenticated(request: NextRequest, pathname: string, status = 401) {
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Authentication required' }, { status });
  }
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('redirect', pathname);
  return NextResponse.redirect(loginUrl);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Bypass middleware for static assets and certain API routes
  if (BYPASS_ROUTES.some(route => pathname.startsWith(route))) {
    return NextResponse.next();
  }

  // Check setup and auth status via internal API call
  // We need to make this call to check the database state
  try {
    // Use internal HTTP endpoint to avoid HTTPS proxy loop
    // In Docker: Next.js runs on port 3000 internally
    // In dev: Uses PORT env var or defaults to 3000
    const internalPort = process.env.PORT || '3000';
    const baseUrl = `http://127.0.0.1:${internalPort}`;
    const sessionResponse = await fetch(`${baseUrl}/api/auth/session`, {
      headers: {
        cookie: request.headers.get('cookie') || '',
      },
      cache: 'no-store', // Prevent caching of session checks
    });

    if (!sessionResponse.ok) {
      // If session API fails, reject (fail-closed for security)
      console.error('Session API failed with status:', sessionResponse.status);
      return rejectUnauthenticated(request, pathname, 503);
    }

    const sessionData = await sessionResponse.json();
    const { authenticated, setupComplete, authEnabled } = sessionData;

    // If setup is not complete, redirect to setup (unless already on setup page or using setup-related APIs)
    if (!setupComplete && 
        !pathname.startsWith('/setup') && 
        !pathname.startsWith('/api/setup') &&
        !pathname.startsWith('/api/settings/test-')) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Setup has not been completed' }, { status: 403 });
      }
      return NextResponse.redirect(new URL('/setup', request.url));
    }

    // If setup is complete but on setup page, redirect to home
    if (setupComplete && pathname.startsWith('/setup')) {
      return NextResponse.redirect(new URL('/', request.url));
    }

    // If auth is enabled, check authentication
    if (authEnabled && setupComplete) {
      const isPublicRoute = PUBLIC_ROUTES.some(route => pathname.startsWith(route));

      if (!authenticated && !isPublicRoute) {
        return rejectUnauthenticated(request, pathname);
      }

      // If authenticated and on login page, redirect to home
      if (authenticated && pathname === '/login') {
        return NextResponse.redirect(new URL('/', request.url));
      }
    }

    return NextResponse.next();
  } catch (error) {
    // If there's an error checking auth, fail closed except for public routes
    // (which also avoids redirect loops on /login and /setup)
    console.error('Middleware error:', error);
    if (PUBLIC_ROUTES.some(route => pathname.startsWith(route))) {
      return NextResponse.next();
    }
    return rejectUnauthenticated(request, pathname, 503);
  }
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     */
    '/((?!_next/static|_next/image|favicon.ico|public/).*)',
  ],
};

