# UniVerse-City Mobile

Expo / React Native companion app for UniVerse-City. It lives in this folder so the existing Next.js website and its Vercel deployment remain untouched.

## Stack
- Expo SDK 54, React Native, Expo Router
- Firebase Authentication (React Native persistence)
- Cloud Firestore (shared project: `theyoungvoice1`)

## Setup
1. Install Node.js 20.19+ and run `npm install` from this folder.
2. Copy `.env.example` to `.env` and fill in the Firebase Web App configuration from the existing Firebase project.
3. Create OAuth client IDs for the Android package `com.argnol.universecity` and the Expo development environment; add them as `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`.
4. Run `npx expo start`, then scan the QR code with Expo Go or use an Android emulator.

## Shared backend
The app points to the existing Firebase project `theyoungvoice1`. It reads published Community posts from `communityPosts`; the website remains the source of truth for moderation and administration. Do not loosen Firestore rules to make the mobile client work. Any additional permissions should be reviewed against the existing website rules first.

## Current milestone
- Expo app shell and native tab navigation
- Premium warm-neutral UniVerse-City visual foundation
- Live Community feed read from the existing Firestore collection
- Firebase Auth initialized with AsyncStorage persistence
- Home, Projects and Profile foundations

Google sign-in, post creation/likes/comments, project catalogue/submission, and push notifications are next integration milestones. No production Firebase secrets are committed here.
