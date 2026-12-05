# UniVerse-City Mobile

The native Android/iOS companion to UniVerse-City. This app lives in `mobile/` and is intentionally isolated from the existing Next.js website.

## Stack
- Expo SDK 54, React Native, TypeScript and Expo Router
- Firebase Authentication with React Native AsyncStorage persistence
- Cloud Firestore using the existing Firebase project: `theyoungvoice1`

## Local setup
1. Use Node.js 20.19 or newer.
2. From this directory, run `npm install`.
3. Copy `.env.example` to `.env`.
4. Fill in the Firebase Web App values from Firebase Console → Project settings → Your apps.
5. Configure Google OAuth client IDs for the app's Android package `com.argnol.universecity` and web client. Add them to the matching `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` values. For Android builds, register the app's signing SHA-1 fingerprint in Google Cloud/Firebase.
6. Run `npx expo start` and open the app in an emulator or compatible Expo development build.

## Build an Android APK
Install the EAS CLI and authenticate with Expo, then run:

```bash
eas build --platform android --profile preview
```

The preview profile is configured to produce an installable APK. A production Play Store build can be configured separately after device testing.

## Shared backend and safety
- The mobile app uses the existing `theyoungvoice1` Firebase project; it does not create a separate user database.
- Published Community posts and approved Projects are read from the same Firestore collections used by the website.
- Community post creation, likes, comments and profile creation follow the existing Firestore document shapes and rules.
- Website admin moderation remains authoritative. No Firestore rules are loosened by this mobile branch.
- No Firebase credentials or OAuth secrets are committed. The `.env` file must remain local and untracked.

## Implemented in this branch
- Native Home, Community, Projects and Profile tabs with a warm-neutral UniVerse-City design.
- Live Community timeline from `communityPosts`.
- Google OAuth sign-in flow scaffold using the configured mobile OAuth client IDs.
- Community profile creation with unique username reservation.
- Community post creation, likes and comments.
- Live approved-project catalogue from `projects`.
- Firebase Auth persistence using AsyncStorage.

## Still to complete before release
- Add the real Firebase and Google OAuth configuration, then verify sign-in on a physical Android device.
- Finish project detail, endorsement and secure submission/upload flows (including the existing project file-storage service).
- Add push notifications and final QA.
- Run the Expo typecheck and Android EAS build, then test the APK on multiple screen sizes.

The mobile app is a separate frontend; the existing website deployment and admin experience remain unchanged.
