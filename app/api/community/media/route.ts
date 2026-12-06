import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export const runtime = 'nodejs';

const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
type FirebaseClaims = { sub?: string; aud?: string; iss?: string; exp?: number; iat?: number };

function json(message: string, status: number) {
  return new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

function storage() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error('Cloudflare R2 is not configured in Vercel.');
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

function decodePart(value: string) {
  return JSON.parse(atob(value.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
}

async function verifyToken(request: Request): Promise<FirebaseClaims> {
  if (!PROJECT_ID) throw new Error('Firebase project configuration is missing.');
  const token = request.headers.get('Authorization')?.replace(/^Bearer\\s+/i, '');
  if (!token) throw new Error('Sign in is required.');
  const [headerPart, payloadPart, signaturePart] = token.split('.');
  if (!headerPart || !payloadPart || !signaturePart) throw new Error('Invalid sign-in token.');
  const header = decodePart(headerPart) as { alg?: string; kid?: string };
  const claims = decodePart(payloadPart) as FirebaseClaims;
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Invalid sign-in token.');
  const keyResponse = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  if (!keyResponse.ok) throw new Error('Could not verify sign-in.');
  const keys = (await keyResponse.json() as { keys: Array<JsonWebKey & { kid?: string }> }).keys;
  const jwk = keys.find(key => key.kid === header.kid);
  if (!jwk) throw new Error('Sign-in key has expired; please sign in again.');
  const publicKey = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(atob(signaturePart.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, signature, new TextEncoder().encode(`${headerPart}.${payloadPart}`));
  const now = Math.floor(Date.now() / 1000);
  if (!valid || claims.aud !== PROJECT_ID || claims.iss !== `https://securetoken.google.com/${PROJECT_ID}`
    || !claims.sub || !claims.exp || claims.exp < now || !claims.iat || claims.iat > now + 60) {
    throw new Error('Sign-in expired or could not be verified.');
  }
  return claims;
}

function extensionFor(type: string) {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[type] || null;
}

function validImage(bytes: Uint8Array, type: string) {
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes[0] === 0x89 && new TextDecoder().decode(bytes.slice(1, 4)) === 'PNG';
  if (type === 'image/webp') return new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
  return false;
}

function validCommunityImageKey(key: string) {
  return /^community\/[A-Za-z0-9_-]+\/(?:posts|profiles)\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/.test(key);
}

export async function POST(request: Request) {
  try {
    const claims = await verifyToken(request);
    if (!claims.sub) return json('Invalid sign-in token.', 401);
    const kind = new URL(request.url).searchParams.get('kind');
    if (kind !== 'post' && kind !== 'profile') return json('Invalid image destination.', 400);
    const contentType = request.headers.get('Content-Type') || '';
    const extension = extensionFor(contentType);
    if (!extension) return json('Choose a JPG, PNG or WebP image.', 415);
    const declaredLength = Number(request.headers.get('Content-Length') || 0);
    if (declaredLength > MAX_IMAGE_BYTES) return json('Images must be 5 MB or smaller.', 413);
    const body = await request.arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX_IMAGE_BYTES) return json('Images must be between 1 byte and 5 MB.', 413);
    const bytes = new Uint8Array(body);
    if (!validImage(bytes, contentType)) return json('The selected file does not match its image type.', 415);
    const { bucket, client } = storage();
    const folder = kind === 'profile' ? 'profiles' : 'posts';
    const key = `community/${claims.sub}/${folder}/${crypto.randomUUID()}.${extension}`;
    await client.send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentLength: body.byteLength,
      ContentType: contentType,
      ContentDisposition: 'inline',
      CacheControl: 'public, max-age=31536000, immutable',
      Metadata: { ownerUid: claims.sub, purpose: kind },
    }));
    return Response.json({ key, url: `/api/community/media?key=${encodeURIComponent(key)}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not upload the image.';
    const status = /sign in|invalid sign-in|expired/i.test(message) ? 401 : message.includes('R2') ? 503 : 500;
    return json(message, status);
  }
}

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get('key') || '';
  if (!validCommunityImageKey(key)) return new Response('Not found.', { status: 404 });
  try {
    const { bucket, client } = storage();
    const image = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!image.Body) return new Response('Not found.', { status: 404 });
    const bytes = await image.Body.transformToByteArray();
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    return new Response(body, {
      headers: {
        'Content-Type': image.ContentType || 'application/octet-stream',
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    });
  } catch {
    return new Response('Could not load this image.', { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const claims = await verifyToken(request);
    const key = new URL(request.url).searchParams.get('key') || '';
    if (!validCommunityImageKey(key) || !key.startsWith(`community/${claims.sub}/`)) {
      return json('You can only remove your own Community images.', 403);
    }
    const { bucket, client } = storage();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    return new Response(null, { status: 204 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not delete the image.';
    const status = /sign in|invalid sign-in|expired/i.test(message) ? 401 : message.includes('R2') ? 503 : 500;
    return json(message, status);
  }
}
