'use client';
import { useCallback, useEffect, useState } from 'react';
import { addDoc, collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore/lite';
import { db } from '@/lib/firebase';
import { auth } from '@/lib/firebaseAuth';
import { VerificationBadge } from '@/lib/VerificationBadge';
import { adminUpdateCommunityProfile } from '@/lib/communityProfiles';

type VerificationType = 'verified' | 'founder' | 'official';
type Profile = { uid: string; displayName: string; username: string; photoURL: string | null; verified: boolean; verificationType?: VerificationType | null };

const PERMANENT_BADGES: Record<string, { type: 'founder' | 'official'; label: string }> = {
  fWW8huMp3Th8nSvQvLRUCA0nnpA3: { type: 'founder', label: 'Permanent Founder' },
  Kmb37k19HFU5x79hx63sA6si4MN2: { type: 'founder', label: 'Permanent Founder' },
  v8ch9T0lpLXw6aMG7D52F4Szahz2: { type: 'official', label: 'Permanent Official' },
};

export default function VerificationAdminPage() {
 const [items,setItems]=useState<Profile[]>([]);
 const [search,setSearch]=useState('');
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [editId,setEditId]=useState<string|null>(null);
 const [editName,setEditName]=useState('');
 const [editUsername,setEditUsername]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try {
   const snap=await getDocs(query(collection(db,'communityProfiles'),orderBy('displayName'),limit(200)));
   const profiles=snap.docs.map(d=>({uid:d.id,...d.data()} as Profile));
   // Enforce the fixed badge assignments whenever these profiles are loaded.
   for (const profile of profiles) {
    const permanent=PERMANENT_BADGES[profile.uid];
    if (permanent && (profile.verified!==true || profile.verificationType!==permanent.type)) {
     await updateDoc(doc(db,'communityProfiles',profile.uid),{verified:true,verificationType:permanent.type,updatedAt:serverTimestamp()});
     profile.verified=true; profile.verificationType=permanent.type;
    }
   }
   setItems(profiles);
  } catch(e) { setError(e instanceof Error?e.message:'Could not load profiles or enforce permanent badges.'); }
  finally { setLoading(false); }
 },[]);
 useEffect(()=>{void load();},[load]);
 async function toggle(profile:Profile){
  if(PERMANENT_BADGES[profile.uid]) return;
  const next=!profile.verified;
  setError('');
  // Keep the profile write and audit-log write separate so we can identify
  // which Firestore permission check is actually failing.
  try {
   await updateDoc(doc(db,'communityProfiles',profile.uid),{verified:next,verificationType:next?'verified':null,updatedAt:serverTimestamp()});
  } catch(e) {
   console.error('Verification profile update failed:',e);
   const detail=e instanceof Error?e.message:'Unknown Firestore error';
   setError(`The badge was not changed. Firestore denied the communityProfiles update: ${detail}`);
   return;
  }
  setItems(old=>old.map(p=>p.uid===profile.uid?{...p,verified:next,verificationType:next?'verified':null}:p));
  try {
   await addDoc(collection(db,'moderationLogs'),{actorEmail:auth.currentUser?.email||'',action:next?'verification_granted':'verification_revoked',targetUid:profile.uid,reason:next?'Blue verification badge granted':'Verification badge revoked',createdAt:serverTimestamp()});
  } catch(e) {
   console.error('Verification moderation log write failed:',e);
   const detail=e instanceof Error?e.message:'Unknown Firestore error';
   setError(`The badge was successfully ${next?'granted':'revoked'}, but Firestore denied the moderationLogs history entry: ${detail}`);
  }
 }
 async function saveProfile(profile:Profile){
  try {
   await adminUpdateCommunityProfile(profile.uid,editName,editUsername);
   await addDoc(collection(db,'moderationLogs'),{actorEmail:auth.currentUser?.email||'',action:'profile_corrected',targetUid:profile.uid,reason:'Administrator corrected display name or username',createdAt:serverTimestamp()});
   setItems(old=>old.map(p=>p.uid===profile.uid?{...p,displayName:editName.trim(),username:editUsername.trim().toLowerCase()}:p));setEditId(null);
  } catch(e) { setError(e instanceof Error?e.message:'Could not update student profile.'); }
 }
 const visible=items.filter(p=>[p.displayName,p.username,p.uid].some(v=>v.toLowerCase().includes(search.toLowerCase())));
 return <div>
  <div className="border-b border-[#e5dfd4] pb-6"><p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#a17b47]">Community · Identity</p><h1 className="mt-2 font-serif text-4xl text-[#292e28]">Student profiles & verification</h1><p className="mt-2 text-sm text-[#77766f]">Grant or revoke standard blue verification. Founder and official badges assigned to protected accounts are permanent.</p></div>
  {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, username or UID" className="mt-6 w-full rounded-xl border border-[#e3ded4] bg-white px-4 py-3 text-sm sm:max-w-md"/>
  <section className="mt-5 overflow-hidden rounded-2xl border border-[#e7e2d8] bg-[#fbfaf7]">{loading?<p className="p-6 text-sm">Loading profiles…</p>:visible.length===0?<p className="p-6 text-sm text-[#77766f]">No matching profiles.</p>:visible.map(p=>{
   const permanent=PERMANENT_BADGES[p.uid];
   const shownType=permanent?.type || (p.verified ? (p.verificationType||'verified') : null);
   return <div key={p.uid} className="border-b border-[#eee9e0] p-5 last:border-0">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="flex items-center gap-2 text-sm font-semibold text-[#34372f]">{p.displayName}{shownType&&<VerificationBadge type={shownType}/>}</p><p className="mt-1 text-xs text-[#77766f]">@{p.username} · {p.uid}</p>{permanent&&<div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[#d8cbbb] bg-[#f3eee7] px-3 py-2 text-xs font-semibold text-[#70583f]" role="status" aria-label={`Locked permanent ${permanent.type} badge`}><span aria-hidden="true">🔒</span><span>{permanent.label} badge · Permanent badge — cannot be changed or revoked</span></div>}</div><div className="flex flex-wrap gap-2"><button onClick={()=>{setEditId(editId===p.uid?null:p.uid);setEditName(p.displayName);setEditUsername(p.username);}} className="rounded-full border border-[#ded9cf] px-4 py-2 text-[10px] font-bold uppercase tracking-wide">Edit profile</button>{permanent?<button type="button" disabled aria-disabled="true" title="This badge is permanent and cannot be changed or revoked" className="cursor-not-allowed rounded-full border border-[#d8cbbb] bg-[#f3eee7] px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-[#8a7863] opacity-90">🔒 Locked permanently</button>:<button onClick={()=>void toggle(p)} className="rounded-full border border-[#ded9cf] px-4 py-2 text-[10px] font-bold uppercase tracking-wide">{p.verified?'Revoke blue badge':'Grant blue badge'}</button>}</div></div>
    {editId===p.uid&&<div className="mt-4 grid gap-2 sm:grid-cols-3"><input aria-label="Display name" value={editName} onChange={e=>setEditName(e.target.value)} maxLength={60} className="rounded border border-[#ded9cf] bg-white px-3 py-2 text-xs"/><input aria-label="Username" value={editUsername} onChange={e=>setEditUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,''))} maxLength={20} className="rounded border border-[#ded9cf] bg-white px-3 py-2 text-xs"/><div className="flex gap-2"><button onClick={()=>void saveProfile(p)} className="rounded bg-[#263128] px-3 py-2 text-xs text-white">Save changes</button><button onClick={()=>setEditId(null)} className="px-3 py-2 text-xs">Cancel</button></div></div>}
   </div>;
  })}</section>
  <p className="mt-3 text-[10px] text-[#96938a]">Showing up to 200 profiles. Standard verification changes are recorded in moderation history.</p>
 </div>;
}
