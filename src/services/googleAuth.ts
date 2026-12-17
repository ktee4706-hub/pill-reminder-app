import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { GOOGLE_OAUTH_CONFIG } from '../config/oauth';
import { GoogleAuthProfile } from '../types/models';

if (Platform.OS !== 'web') {
  WebBrowser.maybeCompleteAuthSession();
}

export const GOOGLE_DISCOVERY: AuthSession.DiscoveryDocument = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

const WEB_OAUTH_STATE_KEY = 'pill_reminder_web_oauth_state_v1';

interface StoredWebOAuthState {
  state: string;
  codeVerifier?: string;
  nonce?: string;
}

export function getEffectiveGoogleClientId(): string {
  if (Platform.OS === 'ios' && GOOGLE_OAUTH_CONFIG.iosClientId) {
    return GOOGLE_OAUTH_CONFIG.iosClientId;
  }
  if (Platform.OS === 'android' && GOOGLE_OAUTH_CONFIG.androidClientId) {
    return GOOGLE_OAUTH_CONFIG.androidClientId;
  }
  return GOOGLE_OAUTH_CONFIG.clientId;
}

export function getAndroidReversedClientIdScheme(): string {
  const androidClientId = GOOGLE_OAUTH_CONFIG.androidClientId;
  const suffix = '.apps.googleusercontent.com';
  const prefix = androidClientId.endsWith(suffix)
    ? androidClientId.slice(0, -suffix.length)
    : androidClientId;
  return `com.googleusercontent.apps.${prefix}`;
}

/**
 * Returns the exact OAuth redirect URI with any trailing slash stripped.
 * - Web (port 8081): strictly "http://localhost:8081/app" (no trailing "/").
 * - Android: strictly "com.googleusercontent.apps.<id>:/oauth2redirect" (single slash ":/").
 * - iOS / other native: "pillreminder://oauthredirect".
 */
export function buildGoogleRedirectUri(): string {
  if (Platform.OS === 'web') {
    const rawOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'http://localhost:8081';
    return `${rawOrigin.replace(/\/+$/, '')}/app`;
  }
  if (Platform.OS === 'android') {
    return `${getAndroidReversedClientIdScheme()}:/oauth2redirect`;
  }
  return AuthSession.makeRedirectUri({
    native: 'pillreminder://oauthredirect',
    scheme: 'pillreminder',
    path: 'oauthredirect',
  }).replace(/\/+$/, '');
}

function generateRandomUrlSafeString(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computePkceChallenge(verifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(verifier);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Starts Google OAuth on Web via full-page redirect (no cross-origin popup,
 * so Chrome never logs Cross-Origin-Opener-Policy popup errors).
 */
export async function startWebGoogleRedirectSignIn(options?: {
  useCodeFlow?: boolean;
}): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;

  const clientId = getEffectiveGoogleClientId();
  const redirectUri = buildGoogleRedirectUri();
  const state = generateRandomUrlSafeString(16);
  const useCodeFlow = Boolean(options?.useCodeFlow && GOOGLE_OAUTH_CONFIG.oauthBackendUrl);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: useCodeFlow ? 'code' : 'token id_token',
    scope: GOOGLE_OAUTH_CONFIG.scopes.join(' '),
    state,
    prompt: 'select_account',
  });

  const storedState: StoredWebOAuthState = { state };

  if (useCodeFlow && globalThis.crypto?.subtle) {
    const codeVerifier = generateRandomUrlSafeString(32);
    const codeChallenge = await computePkceChallenge(codeVerifier);
    storedState.codeVerifier = codeVerifier;
    params.set('code_challenge', codeChallenge);
    params.set('code_challenge_method', 'S256');
  } else if (!useCodeFlow && globalThis.crypto?.subtle) {
    const rawNonce = generateRandomUrlSafeString(16);
    const hashedNonce = await sha256Hex(rawNonce);
    storedState.nonce = rawNonce;
    params.set('nonce', hashedNonce);
  }

  try {
    window.sessionStorage?.setItem(WEB_OAUTH_STATE_KEY, JSON.stringify(storedState));
  } catch {
    // Ignore sessionStorage restrictions
  }

  const authUrl = `${GOOGLE_DISCOVERY.authorizationEndpoint}?${params.toString()}`;
  window.location.assign(authUrl);
}

export type WebOAuthCallbackResult =
  | {
      type: 'success';
      accessToken?: string;
      idToken?: string;
      nonce?: string;
      code?: string;
      codeVerifier?: string;
    }
  | { type: 'error'; message: string }
  | null;

/**
 * Consumes Google OAuth callback parameters from `window.location.hash` or `window.location.search`
 * on Web, validates CSRF `state`, and restores the clean `/app` URL.
 */
export function consumeWebGoogleRedirectCallback(): WebOAuthCallbackResult {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) {
    return null;
  }

  const hashStr = window.location.hash?.startsWith('#') ? window.location.hash.slice(1) : '';
  const searchStr = window.location.search?.startsWith('?') ? window.location.search.slice(1) : '';

  const hashParams = new URLSearchParams(hashStr);
  const searchParams = new URLSearchParams(searchStr);

  const accessToken = hashParams.get('access_token') || searchParams.get('access_token');
  const idToken = hashParams.get('id_token') || searchParams.get('id_token');
  const code = searchParams.get('code') || hashParams.get('code');
  const error = searchParams.get('error') || hashParams.get('error');
  const errorDesc =
    searchParams.get('error_description') || hashParams.get('error_description');
  const returnedState = hashParams.get('state') || searchParams.get('state');

  if (!accessToken && !idToken && !code && !error) {
    return null;
  }

  let expected: StoredWebOAuthState | null = null;
  try {
    const raw = window.sessionStorage?.getItem(WEB_OAUTH_STATE_KEY);
    if (raw) {
      expected = JSON.parse(raw) as StoredWebOAuthState;
    }
    window.sessionStorage?.removeItem(WEB_OAUTH_STATE_KEY);
  } catch {
    expected = null;
  }

  // Restore clean /app URL without trailing slash or OAuth hash/query tokens
  try {
    window.history?.replaceState(null, '', '/app');
  } catch {
    // Ignore history restrictions
  }

  if (expected && returnedState !== expected.state) {
    return {
      type: 'error',
      message: 'Google Sign-In state verification failed. Please try again.',
    };
  }

  if (error) {
    return {
      type: 'error',
      message: errorDesc || error || 'Google Sign-In was cancelled or failed.',
    };
  }

  return {
    type: 'success',
    accessToken: accessToken || undefined,
    idToken: idToken || undefined,
    nonce: expected?.nonce,
    code: code || undefined,
    codeVerifier: expected?.codeVerifier,
  };
}

export async function fetchGoogleUserProfile(
  accessToken: string,
  verifiedByServer = false
): Promise<GoogleAuthProfile> {
  const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!userInfoRes.ok) {
    throw new Error('Failed to retrieve Google user profile.');
  }

  const userInfo = (await userInfoRes.json()) as {
    sub: string;
    email: string;
    name: string;
    picture?: string;
  };

  return {
    id: userInfo.sub,
    email: userInfo.email,
    name: userInfo.name,
    picture: userInfo.picture,
    signedInAt: new Date().toISOString(),
    verifiedByServer,
  };
}

/**
 * Completes sign-in from an OAuth authorization code.
 * - If a confidential backend (`EXPO_PUBLIC_OAUTH_BACKEND_URL`) is configured, delegates
 *   code exchange to the server (which holds the client secret safely in env).
 * - Otherwise uses PKCE public token exchange directly with Google, never exposing any secret.
 */
export async function completeGoogleSignIn(params: {
  code: string;
  codeVerifier?: string;
  redirectUri: string;
}): Promise<GoogleAuthProfile> {
  const clientId = getEffectiveGoogleClientId();
  const normalizedRedirectUri = params.redirectUri.replace(/\/+$/, '');

  if (GOOGLE_OAUTH_CONFIG.oauthBackendUrl) {
    const serverResponse = await fetch(
      `${GOOGLE_OAUTH_CONFIG.oauthBackendUrl.replace(/\/+$/, '')}/auth/google/exchange`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: params.code,
          codeVerifier: params.codeVerifier,
          redirectUri: normalizedRedirectUri,
          clientId,
        }),
      }
    );

    if (!serverResponse.ok) {
      const errorText = await serverResponse.text();
      throw new Error(`OAuth backend exchange failed (${serverResponse.status}): ${errorText}`);
    }

    const data = (await serverResponse.json()) as {
      user: { sub: string; email: string; name: string; picture?: string };
    };

    return {
      id: data.user.sub,
      email: data.user.email,
      name: data.user.name,
      picture: data.user.picture,
      signedInAt: new Date().toISOString(),
      verifiedByServer: true,
    };
  }

  // Fallback PKCE token exchange without any client secret in the mobile bundle
  const tokenResult = await AuthSession.exchangeCodeAsync(
    {
      clientId,
      code: params.code,
      redirectUri: normalizedRedirectUri,
      extraParams: params.codeVerifier ? { code_verifier: params.codeVerifier } : undefined,
    },
    GOOGLE_DISCOVERY
  );

  if (!tokenResult.accessToken) {
    throw new Error('Google sign-in did not return an access token.');
  }

  return fetchGoogleUserProfile(tokenResult.accessToken, false);
}
