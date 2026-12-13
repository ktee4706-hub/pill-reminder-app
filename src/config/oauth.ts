/**
 * Public Google OAuth client configuration for the mobile app.
 *
 * SECURITY: Never place the Google Client Secret in mobile client code
 * or `EXPO_PUBLIC_*` environment variables, as mobile binaries can be decompiled.
 * Confidential client secret exchange belongs strictly on the backend server (`server/`).
 */
export const GOOGLE_OAUTH_CONFIG = {
  /** Public Web/OAuth Client ID configured for Pill Reminder */
  clientId:
    process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID ||
    '13504827014-gdn9ek14fgld87pp3ad8m7jh3q2f0hq4.apps.googleusercontent.com',
  /** Optional platform-specific OAuth Client IDs if configured in Google Cloud Console */
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || undefined,
  /** Optional backend endpoint for confidential code exchange (reads secret from server env) */
  oauthBackendUrl: process.env.EXPO_PUBLIC_OAUTH_BACKEND_URL || '',
  scopes: ['openid', 'profile', 'email'] as string[],
} as const;
