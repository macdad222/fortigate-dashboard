import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Routes that don't require authentication
const PUBLIC_ROUTES = ['/login', '/setup', '/api/auth', '/api/setup', '/api/collect', '/api/fortigate', '/api/trend', '/api/settings/test-connection', '/api/settings/client'];

// Routes that should bypass all middleware checks
const BYPASS_ROUTES = ['/api/auth/session', '/_next', '/favicon.ico'];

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
      // If session API fails, redirect to login (fail-closed for security)
      console.error('Session API failed with status:', sessionResponse.status);
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }

    const sessionData = await sessionResponse.json();
    const { authenticated, setupComplete, authEnabled } = sessionData;

    // If setup is not complete, redirect to setup (unless already on setup page or using setup-related APIs)
    if (!setupComplete && 
        !pathname.startsWith('/setup') && 
        !pathname.startsWith('/api/setup') &&
        !pathname.startsWith('/api/settings')) {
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
        // Redirect to login for protected routes
        const loginUrl = new URL('/login', request.url);
        loginUrl.searchParams.set('redirect', pathname);
        return NextResponse.redirect(loginUrl);
      }

      // If authenticated and on login page, redirect to home
      if (authenticated && pathname === '/login') {
        return NextResponse.redirect(new URL('/', request.url));
      }
    }

    return NextResponse.next();
  } catch (error) {
    // If there's an error checking auth, redirect to login (fail-closed for security)
    console.error('Middleware error:', error);
    // Only redirect to login if not already on login/setup pages to avoid redirect loops
    if (!pathname.startsWith('/login') && !pathname.startsWith('/setup') && !pathname.startsWith('/api/')) {
      const loginUrl = new URL('/login', request.url);
      loginUrl.searchParams.set('redirect', pathname);
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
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

