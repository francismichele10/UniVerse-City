import { timingSafeEqual } from 'node:crypto';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';

export const runtime = 'nodejs';
export const maxDuration = 60;

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const GRACE_PERIOD_MS = 48 * 60 * 60 * 1000;
const MAX_DELETES_PER_RUN = 500;
const COMMUNITY_KEY = /^community\/[A-Za-z0-9_-]+\/(?:posts|profiles)\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/;

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

function json(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function base64Url(value: string | Uint8Array) {
  const bytes = typeof value === 'string' ? Buffer.from(value) : Buffer.from(value);
  return bytes.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function storage() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('Cloudflare R2 credentials are not configured.');
  }
  return {
    bucket,
    client: new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId, secretAccessKey },
    }),
  };
}

function readServiceAccount(): ServiceAccount {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured.');
  const account = JSON.parse(raw) as ServiceAccount;
  if (!account.client_email || !account.private_key) {
    throw new Error('Firebase service account JSON is missing client_email or private_key.');
  }
  return account;
}

async function getFirestoreAccessToken(account: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: account.token_uri || 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claims}`;
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
  const keyBytes = Uint8Array.from(Buffer.from(pem, 'base64'));
  const key = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  const response = await fetch(account.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Could not obtain a Google access token for Firestore cleanup.');
  const token = await response.json() as { access_token?: string };
  if (!token.access_token) throw new Error('Google did not return a Firestore access token.');
  return token.access_token;
}

function stringField(fields: Record<string, any> | undefined, name: string) {
  const value = fields?.[name]?.stringValue;
  return typeof value === 'string' ? value : '';
}

async function readReferencedImageKeys(accessToken: string) {
  if (!PROJECT_ID) throw new Error('NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured.');
  const references = new Set<string>();

  // Read every document (including hidden/unpublished posts) before considering deletion.
  for (const collection of ['communityPosts', 'communityProfiles']) {
    let pageToken = '';
    do {
      const url = new URL(
        `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}`,
      );
      url.searchParams.set('pageSize', '300');
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(`Firestore cleanup could not read ${collection}.`);
      const page = await response.json() as {
        documents?: Array<{ fields?: Record<string, any> }>;
        nextPageToken?: string;
      };
      for (const document of page.documents || []) {
        const key = collection === 'communityPosts'
          ? stringField(document.fields, 'imageKey')
          : stringField(document.fields, 'photoKey');
        if (key && COMMUNITY_KEY.test(key)) references.add(key);
      }
      pageToken = page.nextPageToken || '';
    } while (pageToken);
  }
  return references;
}

export async function GET(request: Request) {
  const dryRun = new URL(request.url).searchParams.get('dryRun') === '1';
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get('authorization') || '';
  const supplied = authorization.replace(/^Bearer\s+/i, '');
  const suppliedBytes = Buffer.from(supplied);
  const secretBytes = Buffer.from(secret || '');
  if (!secret || suppliedBytes.length !== secretBytes.length
    || !timingSafeEqual(suppliedBytes, secretBytes)) {
    return json({ error: 'Unauthorized.' }, 401);
  }
  if (process.env.COMMUNITY_R2_CLEANUP_ENABLED !== 'true' && !dryRun) {
    return json({ mode: 'disabled', message: 'Automatic deletion is disabled until the Firestore service account is configured and the dry run is reviewed.' });
  }
  try {
    const account = readServiceAccount();
    const accessToken = await getFirestoreAccessToken(account);
    const referencedKeys = await readReferencedImageKeys(accessToken);
    const { bucket, client } = storage();
    const cutoff = Date.now() - GRACE_PERIOD_MS;
    const candidates: string[] = [];
    let continuationToken: string | undefined;

    // Finish listing before deleting. A listing error aborts the run safely.
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: 'community/',
        ContinuationToken: continuationToken,
        MaxKeys: 1000,
      }));
      for (const object of page.Contents || []) {
        if (!object.Key || !COMMUNITY_KEY.test(object.Key)) continue;
        if (referencedKeys.has(object.Key)) continue;
        if (!object.LastModified || object.LastModified.getTime() > cutoff) continue;
        candidates.push(object.Key);
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);

    const selected = candidates.slice(0, MAX_DELETES_PER_RUN);
    if (!dryRun && selected.length) {
      const result = await client.send(new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: { Objects: selected.map(Key => ({ Key })), Quiet: false },
      }));
      if (result.Errors?.length) {
        console.error('Community R2 cleanup had deletion errors:', result.Errors);
      }
      return json({
        mode: 'cleanup',
        referencedImages: referencedKeys.size,
        orphanCandidates: candidates.length,
        deleted: result.Deleted?.length || 0,
        failed: result.Errors?.length || 0,
        remainingForNextRun: Math.max(0, candidates.length - selected.length),
        gracePeriodHours: 48,
      });
    }

    return json({
      mode: dryRun ? 'dry-run' : 'cleanup',
      referencedImages: referencedKeys.size,
      orphanCandidates: candidates.length,
      wouldDelete: dryRun ? selected.length : 0,
      deleted: 0,
      remainingForNextRun: Math.max(0, candidates.length - selected.length),
      gracePeriodHours: 48,
      deleteLimitPerRun: MAX_DELETES_PER_RUN,
    });
  } catch (error) {
    console.error('Community R2 cleanup failed safely:', error);
    return json({ error: error instanceof Error ? error.message : 'Cleanup failed.' }, 500);
  }
}
