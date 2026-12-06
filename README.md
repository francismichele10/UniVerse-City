# UniVerse-City

**Every voice has a story.**

🌐 **Website:** https://universecityhub.com

UniVerse-City is a student-focused digital platform built to share stories, ideas, interviews, and perspectives from the student community.

More than a publishing platform, it's a space for discovery, expression, and connection — bringing student experiences into focus, one story at a time.

### Explore the Platform

- **Stories** — Student perspectives, experiences, and ideas.
- **Interviews** — Conversations that highlight voices and experiences.
- **Community** — A space for ideas to be discovered and shared.

### Our Mission

To give student voices a platform, ideas an audience, and stories the opportunity to make an impact.

---

*Built with purpose. Driven by student voices.*

**UniVerse-City © 2026**
# Student Projects setup

The Projects section stores submission metadata and review state in the existing
Firebase project. Student submissions use Google Authentication directly; the
Google account name and photo appear on the card, with no Community profile
setup step. PDF files and cover images stay private in Cloudflare R2. The upload
route verifies Firebase ID tokens and caps each file at 20 MB. Cover images are
served only when the matching Firestore project is visible to the requester.
Admin access is checked against the existing `admins/{email}` Firestore documents.

Community post images and profile pictures also use the same private `universe-city` R2 bucket. They are stored under `community/{uid}/posts/` and `community/{uid}/profiles/`; the authenticated upload/delete API owns the objects, while the app serves public images through a read-only route. Replacing a profile picture updates the profile first and then deletes the previous R2 object.

Before enabling submissions in Vercel:

1. The private production R2 bucket is `universe-city`. In Vercel, add
   `R2_BUCKET_NAME=universe-city`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, and
   `R2_SECRET_ACCESS_KEY` as environment variables. Create an R2 S3 token with
   read/write access limited to this bucket. Keep the secret key in Vercel only;
   do not commit or paste it into chat.
   Vercel also needs `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1` for 20 MB PDF
   uploads; `vercel.json` assigns 4 GB memory only to the upload function.
2. Deploy the updated `firestore.rules` and `firestore.indexes.json` to the
   already configured Firebase project. The rules keep pending/rejected
   submissions visible only to their author and admins; only approved projects
   are public.
3. Add the Firebase web app's `NEXT_PUBLIC_FIREBASE_API_KEY`,
   `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
   `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`, and `NEXT_PUBLIC_FIREBASE_APP_ID`
   settings to Vercel for each deployed environment. The ignored `.env.local`
   file contains the real settings for local development only.

The UI includes clearly labeled sample cards until approved submissions exist.
No sample project or student identity is written to Firebase. Endorsement,
comment, and share controls follow the supplied card reference.

## Community image cleanup (Cloudflare R2)

The scheduled route `/api/cron/community-media-cleanup` runs daily at 03:17 UTC.
It compares every Community post's `imageKey` and every Community profile's
`photoKey` against objects in the private R2 bucket. Only unreferenced
Community image objects older than 48 hours are eligible for deletion. The
job reads all Firestore pages before it lists/deletes anything, and aborts
without deleting if Firestore or R2 cannot be read. It removes at most 500
objects per run so large backlogs are handled over multiple days.

Configure these Vercel Production environment variables before enabling
automatic deletion:

- `CRON_SECRET`: a long, random secret used to authenticate the scheduled route.
- `COMMUNITY_R2_CLEANUP_ENABLED=true`: enable deletion only after the service account and dry-run have been verified. Until then the scheduled route safely reports that it is disabled.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete JSON key for a Google Cloud
  service account with the **Cloud Datastore Viewer** role on the Firebase
  project. Keep this secret in Vercel only; never commit it.
- Existing R2 variables: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
  `R2_SECRET_ACCESS_KEY`, and `R2_BUCKET_NAME`.
- Existing `NEXT_PUBLIC_FIREBASE_PROJECT_ID`.

The route supports an authenticated dry run by calling
`/api/cron/community-media-cleanup?dryRun=1`; it reports eligible objects
without deleting them, even while automatic deletion is disabled. Review the
result first, then set `COMMUNITY_R2_CLEANUP_ENABLED=true` to allow the scheduled
invocation to delete eligible objects.
