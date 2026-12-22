import Constants from 'expo-constants';

import type { Auth } from './drive';

export type Account = { email: string; name: string | null };
type Google = typeof import('react-native-nitro-google-signin');

/** Only the files Aklat makes itself, and its own hidden folder. */
const SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
];

const { googleWebClientId: webClientId } = (Constants.expoConfig?.extra ?? {}) as { googleWebClientId?: string };

function load(): Google | null {
  if (!webClientId) return null;
  try {
    // Expo Go doesn't have the native part, and then importing it throws.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const google = require('react-native-nitro-google-signin') as Google;
    google.GoogleOneTapSignIn.configure({ webClientId, scopes: SCOPES });
    return google;
  } catch (error) {
    console.warn('Google sign-in isn’t available', error);
    return null;
  }
}
const google = load();

export const canSignIn = google != null;

export function currentAccount(): Account | null {
  const session = google?.GoogleOneTapSignIn.getCurrentUser();
  // Signed in, but without access to Drive, is not enough.
  if (!session?.user.email || !SCOPES.every((scope) => session.scopes.includes(scope))) return null;
  return { email: session.user.email, name: session.user.name ?? null };
}

/** Null if they changed their mind. */
export async function signIn(): Promise<Account | null> {
  if (!google) throw new Error('This build has no Google sign-in');
  const { GoogleOneTapSignIn, isErrorWithCode, isSuccessResponse, statusCodes } = google;
  await GoogleOneTapSignIn.checkPlayServices();
  if (!isSuccessResponse(await GoogleOneTapSignIn.presentExplicitSignIn())) return null;
  try {
    const { accessToken } = await GoogleOneTapSignIn.requestScopes(SCOPES);
    if (accessToken) return currentAccount();
  } catch (error) {
    if (!isErrorWithCode(error) || error.code !== statusCodes.SIGN_IN_CANCELLED) {
      await signOut();
      throw error;
    }
  }
  await signOut();
  return null;
}

export async function signOut() {
  cached = null;
  await google?.GoogleOneTapSignIn.signOut();
}

let cached: { token: string; until: number } | null = null;

export const auth: Auth = {
  async token() {
    if (cached && cached.until > Date.now()) return cached.token;
    if (!google) throw new Error('This build has no Google sign-in');
    const { accessToken } = await google.GoogleOneTapSignIn.getTokens();
    // Google keeps it for up to an hour itself; this only saves asking for every request.
    cached = { token: accessToken, until: Date.now() + 5 * 60_000 };
    return accessToken;
  },
  async forget(token) {
    cached = null;
    await google?.GoogleOneTapSignIn.clearCachedAccessToken(token);
  },
};
