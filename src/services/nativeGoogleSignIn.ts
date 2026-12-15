import { GoogleAuthProfile } from '../types/models';

/**
 * Web stub for native Google Sign-In so Chrome/web bundles never import
 * native TurboModules from `@react-native-google-signin/google-signin`.
 */
export function configureNativeGoogleSignIn(): void {}

export async function signInWithNativeGoogle(): Promise<GoogleAuthProfile | null> {
  throw new Error('Native Google Sign-In is only available on mobile builds.');
}

export async function signOutNativeGoogle(): Promise<void> {}
