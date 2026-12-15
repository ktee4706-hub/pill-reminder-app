import {
  GoogleSignin,
  isCancelledResponse,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';
import { GOOGLE_OAUTH_CONFIG } from '../config/oauth';
import { GoogleAuthProfile } from '../types/models';

let configured = false;

/**
 * Configures native Google Sign-In (Android Credential Manager / Play Services)
 * using the Web OAuth Client ID. Google Cloud validates package + SHA-1 automatically.
 */
export function configureNativeGoogleSignIn(): void {
  if (configured) return;
  GoogleSignin.configure({
    webClientId:
      process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || GOOGLE_OAUTH_CONFIG.webClientId,
  });
  configured = true;
}

export async function signInWithNativeGoogle(): Promise<GoogleAuthProfile | null> {
  configureNativeGoogleSignIn();

  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const userInfo = await GoogleSignin.signIn();

    if (isCancelledResponse(userInfo)) {
      return null;
    }
    if (!isSuccessResponse(userInfo)) {
      return null;
    }

    const { user, idToken } = userInfo.data;
    return {
      id: user.id,
      email: user.email,
      name: user.name || user.email,
      picture: user.photo ?? undefined,
      idToken: idToken ?? undefined,
      signedInAt: new Date().toISOString(),
      verifiedByServer: Boolean(idToken),
    };
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) {
        return null;
      }
      if (error.code === statusCodes.IN_PROGRESS) {
        throw new Error('Google Sign-In is already in progress.');
      }
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error(
          'Google Play Services is not available or needs updating on this device.'
        );
      }
    }
    throw error;
  }
}

export async function signOutNativeGoogle(): Promise<void> {
  try {
    configureNativeGoogleSignIn();
    await GoogleSignin.signOut();
  } catch {
    // Ignore sign-out errors if user was not signed into native Play Services
  }
}
