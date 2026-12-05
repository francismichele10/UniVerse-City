# UniVerse-City Mobile

The native Android/iOS companion to UniVerse-City. This app lives in `mobile/` and is intentionally isolated from the existing Next.js website.

## Stack
- Expo SDK 54, React Native, TypeScript and Expo Router
- Firebase Authentication with React Native AsyncStorage persistence
- Cloud Firestore using the existing Firebase project: `theyoungvoice1`
- Expo Document Picker and Image Picker for student project attachments

## Local setup
1. Use Node.js 20.19 or newer.
2. From this directory, run `npm install`.
3. Copy `.env.example` to `.env`.
4. Fill in the Firebase Web App values from Firebase Console → Project settings → Your apps.
5. Configure Google OAuth client IDs for Android package `com.argnol.universecity`, iOS bundle ID `com.argnol.universecity`, and web client. Add them to matching `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` values. For Android builds, register the app signing SHA-1 fingerprint in Google Cloud/Firebase.
6. Run `npx expo start` and open the app in an emulator or compatible Expo development build.

## Build an Android APK
Install the EAS CLI and authenticate with Expo, then run:

```bash
eas build --platform android --profile preview
```

The preview profile produces an installable APK. A production Play Store build can be configured separately after device testing.

## Shared backend and safety
- The mobile app uses the existing `theyoungvoice1` Firebase project; it does not create a separate user database.
- Published Community posts and approved Projects are read from the same Firestore collections used by the website.
- Community profile creation, post creation, likes and comments use the existing Firestore document shapes and rules.
- Project catalogue, submission, likes, endorsements and discussions use the existing `projects` collection and subcollections.
- Project PDF and cover uploads use the website's authenticated `/api/projects/upload` endpoint and Cloudflare R2 storage. PDFs up to 20 MB are uploaded in parts; cover images are limited to 5 MB.
- New project submissions are created with `status: pending` and remain unpublished until website administrators approve them.
- Website admin moderation remains authoritative. No Firestore rules are loosened by this mobile branch.
- No Firebase credentials or OAuth secrets are committed. The `.env` file must remain local and untracked.

## Implemented in this branch
- Native Home, Community, Projects and Profile tabs with a warm-neutral UniVerse-City design.
- Live Community timeline, profile/username setup, post creation, likes and comments.
- Google OAuth sign-in flow connected to Firebase Authentication (OAuth client configuration and device verification still required).
- Live approved-project catalogue and project details.
- Native project submission form with dynamic category selection, department, description, cover-image picker and PDF document picker.
- Authenticated Cloudflare R2 uploads, including multipart upload for larger PDFs.
- Project submissions are stored as pending and students can see their submission status and rejection feedback.
- Project PDF opening, likes, endorsements and discussion comments.
- Firebase Auth persistence using AsyncStorage.
- Android APK and production build profiles in `eas.json`.

## Still to complete before release
- Configure real Firebase and Google OAuth values, then verify sign-in and persistence on a physical Android device.
- Verify local file URI → upload behavior and test PDF/cover uploads against the live R2 endpoint.
- Add push notifications and decide which website notifications should be mirrored in the app.
- Review Firestore permission behavior against production, test account restrictions/moderation edge cases, and improve loading/error/empty states.
- Run Expo prebuild and Android EAS APK build, then test the APK on multiple screen sizes.

The mobile app is a separate frontend; the existing website deployment, Firestore rules and admin experience remain unchanged.
