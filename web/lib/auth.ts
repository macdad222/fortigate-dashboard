import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { User } from './settings';
import { getInstallSecrets } from './secrets';

let jwtKey: Uint8Array | null = null;

function getJwtKey(): Uint8Array {
  if (!jwtKey) {
    jwtKey = new TextEncoder().encode(getInstallSecrets().jwtSecret);
  }
  return jwtKey;
}

const COOKIE_NAME = 'fortigate-session';
const TOKEN_EXPIRY = '7d'; // 7 days

export interface SessionPayload {
  userId: number;
  username: string;
  role: string;
  exp?: number;
}

// Create a JWT token
export async function createToken(user: User): Promise<string> {
  const token = await new SignJWT({
    userId: user.id,
    username: user.username,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(TOKEN_EXPIRY)
    .sign(getJwtKey());

  return token;
}

// Verify a JWT token
export async function verifyToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey());
    // Validate payload has required fields
    if (
      typeof payload.userId === 'number' &&
      typeof payload.username === 'string' &&
      typeof payload.role === 'string'
    ) {
      return {
        userId: payload.userId,
        username: payload.username,
        role: payload.role,
        exp: payload.exp,
      };
    }
    return null;
  } catch {
    return null;
  }
}

// Set session cookie
export async function setSessionCookie(user: User): Promise<void> {
  const token = await createToken(user);
  const cookieStore = await cookies();
  
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 24 * 7, // 7 days
    path: '/',
  });
}

// Get current session from cookie
export async function getSession(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  
  if (!token) return null;
  
  return verifyToken(token);
}

// Clear session cookie
export async function clearSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

// Check if user is authenticated (for use in API routes)
export async function isAuthenticated(): Promise<boolean> {
  const session = await getSession();
  return session !== null;
}

// Get session from request headers (for middleware)
export async function getSessionFromRequest(request: Request): Promise<SessionPayload | null> {
  const cookieHeader = request.headers.get('cookie');
  if (!cookieHeader) return null;
  
  const cookies = Object.fromEntries(
    cookieHeader.split('; ').map(c => {
      const [key, ...v] = c.split('=');
      return [key, v.join('=')];
    })
  );
  
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  
  return verifyToken(token);
}

