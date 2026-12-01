import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export const runtime = 'nodejs';
const MAX_BYTES = 20 * 1024 * 1024;
const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
type Claims = { sub?:string; aud?:string; iss?:string; exp?:number; iat?:number; email?:string };

function decodePart(value:string){return JSON.parse(atob(value.replace(/-/g,'+').replace(/_/g,'/'))) as Record<string,unknown>;}
async function verifyToken(request:Request){
  if(!PROJECT_ID)throw new Error('Firebase project configuration is missing.');
  const token=request.headers.get('Authorization')?.replace(/^Bearer\s+/i,'');if(!token)throw new Error('Sign in is required.');
  const [h,p,s]=token.split('.');if(!h||!p||!s)throw new Error('Invalid sign-in token.');
  const header=decodePart(h) as {alg?:string;kid?:string};const claims=decodePart(p) as Claims;
  if(header.alg!=='RS256'||!header.kid)throw new Error('Invalid sign-in token.');
  const keysResponse=await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');if(!keysResponse.ok)throw new Error('Could not verify sign-in.');
  const keys=(await keysResponse.json() as {keys:Array<JsonWebKey & {kid?:string}>}).keys;const jwk=keys.find(key=>key.kid===header.kid);if(!jwk)throw new Error('Sign-in key has expired; please sign in again.');
  const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const valid=await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0)),new TextEncoder().encode(`${h}.${p}`));
  const now=Math.floor(Date.now()/1000);if(!valid||claims.aud!==PROJECT_ID||claims.iss!==`https://securetoken.google.com/${PROJECT_ID}`||!claims.sub||!claims.exp||claims.exp<now||!claims.iat||claims.iat>now+60)throw new Error('Sign-in expired or could not be verified.');
  return claims;
}
function json(message:string,status:number){return new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8'}});}
function storage(){
  const accountId=process.env.R2_ACCOUNT_ID,accessKeyId=process.env.R2_ACCESS_KEY_ID,secretAccessKey=process.env.R2_SECRET_ACCESS_KEY,bucket=process.env.R2_BUCKET_NAME;
  if(!accountId||!accessKeyId||!secretAccessKey||!bucket)throw new Error('Project PDF storage is not configured in Vercel.');
  return {bucket,client:new S3Client({region:'auto',endpoint:`https://${accountId}.r2.cloudflarestorage.com`,credentials:{accessKeyId,secretAccessKey}})};
}
async function requireAdmin(request:Request,claims:Claims){
  if(!claims.email)throw new Error('Administrator access is required.');
  const response=await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/admins/${encodeURIComponent(claims.email)}`,{headers:{Authorization:request.headers.get('Authorization')||''}});
  if(!response.ok)throw new Error('Administrator access is required.');
}
function validObjectKey(key:string){return /^submissions\/[A-Za-z0-9_-]+\/[a-f0-9-]+\.pdf$/.test(key);}

export async function POST(request:Request){
  try{
    const claims=await verifyToken(request);if(!claims.sub)return json('Invalid sign-in token.',401);const declared=Number(request.headers.get('Content-Length')||0);
    if(declared>MAX_BYTES)return json('PDFs must be 20 MB or smaller.',413);
    if(request.headers.get('Content-Type')!=='application/pdf')return json('Only PDF files can be uploaded.',415);
    const body=await request.arrayBuffer();if(!body.byteLength||body.byteLength>MAX_BYTES)return json('PDFs must be between 1 byte and 20 MB.',413);
    if(new TextDecoder().decode(body.slice(0,5))!=='%PDF-')return json('The selected file is not a valid PDF.',415);
    const {bucket,client}=storage(),objectKey=`submissions/${claims.sub}/${crypto.randomUUID()}.pdf`;
    await client.send(new PutObjectCommand({Bucket:bucket,Key:objectKey,Body:new Uint8Array(body),ContentLength:body.byteLength,ContentType:'application/pdf',ContentDisposition:'attachment',Metadata:{ownerUid:claims.sub}}));
    return Response.json({objectKey});
  }catch(error){const message=error instanceof Error?error.message:'Could not save the PDF.';const status=/sign in|invalid sign-in|expired/i.test(message)?401:message.includes('Vercel')?503:500;return json(message,status);}
}

export async function GET(request:Request){
  try{
    const claims=await verifyToken(request);await requireAdmin(request,claims);const key=new URL(request.url).searchParams.get('key')||'';
    if(!validObjectKey(key))return json('Invalid project PDF key.',400);
    const {bucket,client}=storage();const file=await client.send(new GetObjectCommand({Bucket:bucket,Key:key}));if(!file.Body)return json('PDF not found.',404);
    const bytes=await file.Body.transformToByteArray();const body=new ArrayBuffer(bytes.byteLength);new Uint8Array(body).set(bytes);return new Response(body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'inline; filename="project-submission.pdf"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }catch(error){const message=error instanceof Error?error.message:'Could not retrieve the PDF.';const status=message.includes('Administrator')?403:message.includes('Sign in')?401:message.includes('Vercel')?503:500;return json(message,status);}
}

export async function DELETE(request:Request){
  try{
    const claims=await verifyToken(request);await requireAdmin(request,claims);const key=new URL(request.url).searchParams.get('key')||'';
    if(!validObjectKey(key))return json('Invalid project PDF key.',400);
    const {bucket,client}=storage();await client.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));return new Response(null,{status:204});
  }catch(error){const message=error instanceof Error?error.message:'Could not remove the PDF.';const status=message.includes('Administrator')?403:message.includes('Sign in')?401:message.includes('Vercel')?503:500;return json(message,status);}
}
