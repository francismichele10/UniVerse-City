import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const runtime = 'nodejs';

const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

function storage() {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) throw new Error('Project PDF storage is not configured.');
  return { bucket, client: new S3Client({ region: 'auto', endpoint: `https://${accountId}.r2.cloudflarestorage.com`, credentials: { accessKeyId, secretAccessKey } }) };
}

export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('projectId') || '';
  if (!projectId || !apiKey || !/^[A-Za-z0-9_-]{10,40}$/.test(id)) return new Response('Not found.', { status: 404 });

  try {
    const authorization = request.headers.get('Authorization');
    const document = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/projects/${id}?key=${apiKey}`,
      { headers: authorization ? { Authorization: authorization } : undefined, cache: 'no-store' },
    );
    if (!document.ok) return new Response('Not found.', { status: 404 });

    const data = await document.json() as { fields?: Record<string, { stringValue?: string }> };
    const fields = data.fields || {};
    const ownerUid = fields.authorUid?.stringValue || '';
    const pdfKey = fields.pdfKey?.stringValue || '';
    if (fields.status?.stringValue !== 'approved'
      || !/^submissions\/[A-Za-z0-9_-]+\/[a-f0-9-]+\.pdf$/.test(pdfKey)
      || !pdfKey.startsWith(`submissions/${ownerUid}/`)) {
      return new Response('Not found.', { status: 404 });
    }

    const { bucket, client } = storage();
    const url = await getSignedUrl(client, new GetObjectCommand({
      Bucket: bucket,
      Key: pdfKey,
      ResponseContentType: 'application/pdf',
      ResponseContentDisposition: 'inline; filename="project.pdf"',
    }), { expiresIn: 300 });
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } });
  } catch {
    return new Response('Could not open this project PDF.', { status: 503 });
  }
}
