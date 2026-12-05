import { useEffect } from 'react';
import { useIdTokenAuthRequest } from 'expo-auth-session/providers/google';
import { signInWithCredential, GoogleAuthProvider } from 'firebase/auth';
import { auth } from './firebase';

export function useGoogleSignIn() {
  const [request, response, promptAsync] = useIdTokenAuthRequest({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  }, { scheme: 'universecity' });

  useEffect(() => {
    if (response?.type !== 'success') return;
    const idToken = response.params?.id_token || response.authentication?.idToken;
    if (!idToken) {
      console.warn('Google sign-in returned no ID token. Check the OAuth client IDs.');
      return;
    }
    const credential = GoogleAuthProvider.credential(idToken);
    void signInWithCredential(auth, credential).catch(error => console.warn('Google sign-in failed:', error));
  }, [response]);

  return {
    ready: Boolean(request),
    signIn: () => promptAsync(),
  };
}
