import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

export const runtime = 'nodejs';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

function storage() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) throw new Error('Project image storage is not configured.');
  return { bucket, client: new S3Client({ region: 'auto', endpoint: `https://${accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey } }) };
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('projectId') || '';
  if (!projectId || !apiKey || !/^[A-Za-z0-9_-]{10,40}$/.test(id)) return new Response('Not found.', { status: 404 });

  try {
    const authorization = request.headers.get('Authorization');
    const headers = authorization ? { Authorization: authorization } : undefined;
    const document = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/projects/${id}?key=${apiKey}`, { headers, cache: 'no-store' });
    if (!document.ok) return new Response('Not found.', { status: 404 });
    const data = await document.json() as { fields?: Record<string, { stringValue?: string }> };
    const ownerUid = data.fields?.authorUid?.stringValue || '';
    const coverKey = data.fields?.coverKey?.stringValue || '';
    if (!/^covers\/[A-Za-z0-9_-]+\/[a-f0-9-]+\.(jpg|png|webp)$/.test(coverKey) || !coverKey.startsWith(`covers/${ownerUid}/`)) return new Response('Not found.', { status: 404 });

    const { bucket, client } = storage();
    const image = await client.send(new GetObjectCommand({ Bucket: bucket, Key: coverKey }));
    if (!image.Body) return new Response('Not found.', { status: 404 });
    const bytes = await image.Body.transformToByteArray();
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    const isPublic = data.fields?.status?.stringValue === 'approved';
    return new Response(body, { headers: {
      'Content-Type': image.ContentType || 'application/octet-stream',
      'Cache-Control': isPublic ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' : 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    } });
  } catch {
    return new Response('Could not load project image.', { status: 503 });
  }
}
