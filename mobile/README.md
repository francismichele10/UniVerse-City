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
5. Configure Google OAuth client IDs for the app's Android package `com.argnol.universecity`, iOS bundle ID `com.argnol.universecity`, and web client. Add them to the matching `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` values. For Android builds, register the app's signing SHA-1 fingerprint in Google Cloud/Firebase.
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
- Community profile creation, post creation, likes and comments use the existing Firestore document shapes and rules.
- Project catalogue, project details, likes, endorsements and discussions use the existing `projects` collection and subcollections.
- Website admin moderation remains authoritative. No Firestore rules are loosened by this mobile branch.
- No Firebase credentials or OAuth secrets are committed. The `.env` file must remain local and untracked.

## Implemented in this branch
- Native Home, Community, Projects and Profile tabs with a warm-neutral UniVerse-City design.
- Live Community timeline from `communityPosts`.
- Google OAuth sign-in flow connected to Firebase Authentication (OAuth client configuration and device verification still required).
- Community profile creation with unique username reservation.
- Community post creation, likes and comments.
- Live approved-project catalogue and project detail view.
- Project PDF opening, likes and endorsements.
- Project discussion comments.
- Firebase Auth persistence using AsyncStorage.
- Android APK and production build profiles in `eas.json`.

## Still to complete before release
- Add the real Firebase and Google OAuth configuration, then verify sign-in and persistence on a physical Android device.
- Build the native project submission flow, including cover/PDF selection and upload to the existing authenticated Cloudflare R2 upload endpoint.
- Add push notifications and decide which website notifications should be mirrored in the app.
- Review Firestore permission behavior against the production project, test account restrictions/moderation edge cases, and improve loading/error/empty states.
- Run a full Expo prebuild and Android EAS APK build, then test the APK on multiple screen sizes.

The mobile app is a separate frontend; the existing website deployment, Firestore rules and admin experience remain unchanged.
