import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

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
function validPdfKey(key:string){return /^submissions\/[A-Za-z0-9_-]+\/[a-f0-9-]+\.pdf$/.test(key);}
function validObjectKey(key:string){return validPdfKey(key)||/^covers\/[A-Za-z0-9_-]+\/[a-f0-9-]+\.(jpg|png|webp)$/.test(key);}

export async function POST(request:Request){
  try{
    const claims=await verifyToken(request);if(!claims.sub)return json('Invalid sign-in token.',401);const declared=Number(request.headers.get('Content-Length')||0);
    const contentType=request.headers.get('Content-Type')||'';
    const extension:Record<string,string>={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
    if(!extension[contentType])return json('Upload a PDF, JPG, PNG or WebP file.',415);
    if(declared>5*1024*1024)return json('Send PDF files in smaller upload parts.',413);
    const body=await request.arrayBuffer();if(!body.byteLength||body.byteLength>5*1024*1024)return json('Send PDF files in smaller upload parts.',413);
    const bytes=new Uint8Array(body);
    const valid=contentType==='application/pdf'?new TextDecoder().decode(bytes.slice(0,5))==='%PDF-'
      :contentType==='image/jpeg'?bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff
      :contentType==='image/png'?bytes[0]===0x89&&new TextDecoder().decode(bytes.slice(1,4))==='PNG'
      :new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';
    if(!valid)return json('The selected file does not match its file type.',415);
    const {bucket,client}=storage(),kind=contentType==='application/pdf'?'submissions':'covers',objectKey=`${kind}/${claims.sub}/${crypto.randomUUID()}.${extension[contentType]}`;
    await client.send(new PutObjectCommand({Bucket:bucket,Key:objectKey,Body:bytes,ContentLength:body.byteLength,ContentType:contentType,ContentDisposition:contentType==='application/pdf'?'attachment':'inline',Metadata:{ownerUid:claims.sub}}));
    return Response.json({objectKey});
  }catch(error){const message=error instanceof Error?error.message:'Could not save the PDF.';const status=/sign in|invalid sign-in|expired/i.test(message)?401:message.includes('Vercel')?503:500;return json(message,status);}
}

export async function PUT(request:Request){
  try{
    const claims=await verifyToken(request);if(!claims.sub)return json('Invalid sign-in token.',401);
    const action=new URL(request.url).searchParams.get('action')||'';
    const {bucket,client}=storage();
    if(action==='start'){
      const input=await request.json() as {contentType?:string};
      if(input.contentType!=='application/pdf')return json('Multipart upload is only for PDF files.',415);
      const uploadId=crypto.randomUUID(),objectKey=`submissions/${claims.sub}/${uploadId}.pdf`;
      return Response.json({objectKey,uploadId});
    }
    const objectKey=request.headers.get('X-Object-Key')||'';
    const uploadId=request.headers.get('X-Upload-Id')||'';
    if(!validPdfKey(objectKey)||!objectKey.startsWith(`submissions/${claims.sub}/`)||!uploadId||objectKey!==`submissions/${claims.sub}/${uploadId}.pdf`||!/^[a-f0-9-]{36}$/.test(uploadId))return json('Invalid upload session.',400);
    if(action==='part'){
      const partNumber=Number(request.headers.get('X-Part-Number'));
      if(!Number.isInteger(partNumber)||partNumber<1||partNumber>6)return json('Invalid PDF upload part.',400);
      const body=await request.arrayBuffer();if(!body.byteLength||body.byteLength>5*1024*1024)return json('Each upload part must be 5 MB or smaller.',413);
      if(partNumber===1&&new TextDecoder().decode(new Uint8Array(body).slice(0,5))!=='%PDF-')return json('The selected file is not a valid PDF.',415);
      const result=await client.send(new PutObjectCommand({Bucket:bucket,Key:`pending/${claims.sub}/${uploadId}/${partNumber}`,Body:new Uint8Array(body),ContentLength:body.byteLength,ContentType:'application/octet-stream',Metadata:{ownerUid:claims.sub}}));
      return Response.json({partNumber,etag:result.ETag||String(body.byteLength)});
    }
    if(action==='complete'){
      const input=await request.json() as {parts?:Array<{partNumber:number;etag:string}>;size?:number};
      const parts=input.parts||[];
      if(!input.size||input.size>MAX_BYTES||input.size<1||parts.length<1||parts.length>6||parts.some((part,index)=>part.partNumber!==index+1||typeof part.etag!=='string'))return json('PDFs must be between 1 byte and 20 MB.',413);
      const chunks:Uint8Array[]=[];let total=0;
      for(let number=1;number<=parts.length;number++){
        const result=await client.send(new GetObjectCommand({Bucket:bucket,Key:`pending/${claims.sub}/${uploadId}/${number}`}));
        if(!result.Body)return json('A PDF upload part is missing.',400);
        const bytes=await result.Body.transformToByteArray();chunks.push(bytes);total+=bytes.byteLength;
      }
      if(total!==input.size||new TextDecoder().decode(chunks[0].slice(0,5))!=='%PDF-')return json('The uploaded PDF could not be verified.',400);
      const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
      await client.send(new PutObjectCommand({Bucket:bucket,Key:objectKey,Body:bytes,ContentLength:total,ContentType:'application/pdf',ContentDisposition:'attachment',Metadata:{ownerUid:claims.sub}}));
      await Promise.all(Array.from({length:6},(_,index)=>client.send(new DeleteObjectCommand({Bucket:bucket,Key:`pending/${claims.sub}/${uploadId}/${index+1}`}))));
      return Response.json({objectKey});
    }
    if(action==='abort'){
      await Promise.all(Array.from({length:6},(_,index)=>client.send(new DeleteObjectCommand({Bucket:bucket,Key:`pending/${claims.sub}/${uploadId}/${index+1}`}))));
      return new Response(null,{status:204});
    }
    return json('Invalid upload action.',400);
  }catch(error){const message=error instanceof Error?error.message:'Could not upload the PDF.';const status=/sign in|invalid sign-in|expired/i.test(message)?401:message.includes('Vercel')?503:500;return json(message,status);}
}

export async function GET(request:Request){
  try{
    const claims=await verifyToken(request);await requireAdmin(request,claims);const key=new URL(request.url).searchParams.get('key')||'';
    if(!validPdfKey(key))return json('Invalid project PDF key.',400);
    const {bucket,client}=storage();const url=await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key:key,ResponseContentType:'application/pdf',ResponseContentDisposition:'inline; filename="project-submission.pdf"'}),{expiresIn:300});
    return Response.json({url},{headers:{'Cache-Control':'private, no-store'}});
  }catch(error){const message=error instanceof Error?error.message:'Could not retrieve the PDF.';const status=message.includes('Administrator')?403:message.includes('Sign in')?401:message.includes('Vercel')?503:500;return json(message,status);}
}

export async function DELETE(request:Request){
  try{
    const claims=await verifyToken(request);await requireAdmin(request,claims);const key=new URL(request.url).searchParams.get('key')||'';
    if(!validObjectKey(key))return json('Invalid project PDF key.',400);
    const {bucket,client}=storage();await client.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));return new Response(null,{status:204});
  }catch(error){const message=error instanceof Error?error.message:'Could not remove the PDF.';const status=message.includes('Administrator')?403:message.includes('Sign in')?401:message.includes('Vercel')?503:500;return json(message,status);}
}
