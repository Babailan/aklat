// The development preview has no Google sign-in.
import type { Auth } from './drive';

export type Account = { email: string; name: string | null };

const unavailable = async (): Promise<never> => {
  throw new Error('This build has no Google sign-in');
};
export const canSignIn = false;
export const currentAccount = (): Account | null => null;
export const signIn: () => Promise<Account | null> = unavailable;
export const signOut = async () => {};
export const auth: Auth = { token: unavailable, forget: async () => {} };
