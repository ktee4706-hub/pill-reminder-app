/**
 * Public Google OAuth client configuration for the mobile app.
 *
 * SECURITY: Never place the Google Client Secret in mobile client code
 * or `EXPO_PUBLIC_*` environment variables, as mobile binaries can be decompiled.
 * Confidential client secret exchange belongs strictly on the backend server (`server/`).
 */
const WEB_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ||
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
  '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com';

export const GOOGLE_OAUTH_CONFIG = {
  /** Public Web OAuth Client ID (used on Web and as webClientId for native Android Google Sign-In) */
  webClientId: WEB_CLIENT_ID,
  clientId: WEB_CLIENT_ID,
  /** Android OAuth Client ID registered in Google Cloud Console with package + SHA-1 */
  androidClientId:
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ||
    '13504827014-k2d48d1gpbet472oieca7ft2lk0sfqpu.apps.googleusercontent.com',
  /** Optional iOS OAuth Client ID if configured in Google Cloud Console */
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  /** Optional backend endpoint for confidential code exchange (reads secret from server env) */
  oauthBackendUrl: process.env.EXPO_PUBLIC_OAUTH_BACKEND_URL || '',
  scopes: ['openid', 'profile', 'email'] as string[],
} as const;
