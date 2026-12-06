'use client';

import { useEffect, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore/lite';
import type { User } from 'firebase/auth';
import { watchReaderAuth } from '@/lib/readerAuth';
import { db } from '@/lib/firebase';
import { VerificationBadge } from '@/lib/VerificationBadge';
import { applyPermanentVerification } from '@/lib/communityProfiles';

type Profile = {
  uid: string;
  displayName: string;
  username: string;
  photoURL: string | null;
  photoKey?: string | null;
  verified: boolean;
  verificationType?: 'verified' | 'founder' | 'official' | null;
  bio?: string;
};

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'U';
}

async function removeR2Image(user: User, key: string) {
  const token = await user.getIdToken();
  const response = await fetch(`/api/community/media?key=${encodeURIComponent(key)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok && response.status !== 404) throw new Error(await response.text() || 'Could not remove the previous image.');
}

export function CommunityProfileView({ initialProfile }: { initialProfile: Profile }) {
  const [profile, setProfile] = useState(() => applyPermanentVerification(initialProfile));
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [bio, setBio] = useState(initialProfile.bio || '');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => watchReaderAuth(current => {
    setUser(current);
    setAuthChecked(true);
  }), []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const isOwner = Boolean(authChecked && user?.uid === profile.uid);

  function chooseImage(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Choose a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Your profile picture must be 5 MB or smaller.');
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setImageFile(file);
    setPreview(URL.createObjectURL(file));
    setError('');
  }

  function closeEditor() {
    setEditing(false);
    setDisplayName(profile.displayName);
    setBio(profile.bio || '');
    setImageFile(null);
    setPreview('');
    setError('');
  }

  async function saveProfile() {
    if (!user || !isOwner || saving) return;
    const nextName = displayName.trim();
    const nextBio = bio.trim();
    if (nextBio.length > 160) { setError('Your bio must be 160 characters or fewer.'); return; }
    if (nextName.length < 2 || nextName.length > 60) {
      setError('Your display name must be between 2 and 60 characters.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    let uploaded: { key: string; url: string } | null = null;
    try {
      if (imageFile) {
        const token = await user.getIdToken();
        const response = await fetch('/api/community/media?kind=profile', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': imageFile.type },
          body: imageFile,
        });
        if (!response.ok) throw new Error(await response.text() || 'Profile picture upload failed.');
        uploaded = await response.json() as { key: string; url: string };
      }

      const nextProfile = {
        ...profile,
        displayName: nextName,
        bio: nextBio,
        photoURL: uploaded?.url || profile.photoURL,
        photoKey: uploaded?.key || profile.photoKey || null,
      };
      await updateDoc(doc(db, 'communityProfiles', profile.uid), {
        displayName: nextName,
        bio: nextBio,
        ...(uploaded ? { photoURL: uploaded.url, photoKey: uploaded.key } : {}),
        updatedAt: serverTimestamp(),
      });
      setProfile(nextProfile);
      setEditing(false);
      setImageFile(null);
      setPreview('');

      if (uploaded && profile.photoKey && profile.photoKey !== uploaded.key) {
        try {
          await removeR2Image(user, profile.photoKey);
          setMessage('Your profile has been updated. Your previous picture was deleted from Cloudflare R2.');
        } catch (cleanupError) {
          console.error('Old profile picture cleanup failed:', cleanupError);
          setMessage('Your profile was updated, but the previous picture could not be deleted automatically. Please contact support.');
        }
      } else {
        setMessage('Your profile has been updated.');
      }
    } catch (saveError) {
      if (uploaded) {
        try { await removeR2Image(user, uploaded.key); } catch { /* Keep the original profile intact if cleanup is unavailable. */ }
      }
      setError(saveError instanceof Error ? saveError.message : 'Your profile could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  const shownPhoto = preview || profile.photoURL;

  return (
    <main className="mx-auto w-full max-w-[900px] px-0 pb-16 sm:px-5 sm:pt-8">
      <div className="flex h-14 items-center border-b border-[#e7ebef] bg-white px-4 sm:rounded-t-2xl sm:border sm:px-6">
        <a href="/community" className="mr-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-xl text-[#17212b] transition hover:bg-[#f1f4f6]" aria-label="Back to Community">←</a>
        <div><p className="text-sm font-extrabold tracking-tight text-[#17212b]">Community profile</p><p className="text-[11px] text-[#82909c]">Your identity across UniVerse-City</p></div>
      </div>

      <section className="overflow-visible border-b border-[#e7ebef] bg-white sm:rounded-b-2xl sm:border-x sm:border-b">
        <div className="px-5 pb-7 pt-7 sm:px-9 sm:pt-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-[5px] border-white bg-[#e9eff4] text-2xl font-bold text-[#31516a] shadow-sm sm:h-32 sm:w-32">
              {shownPhoto ? <img src={shownPhoto} alt={profile.displayName} className="h-full w-full object-cover" /> : initials(profile.displayName)}
            </div>
            {isOwner && !editing && <button type="button" onClick={() => { setMessage(''); setEditing(true); }} className="mb-2 rounded-full border border-[#cfd9de] bg-white px-5 py-2.5 text-sm font-bold text-[#17212b] transition hover:bg-[#f5f8fa]">Edit profile</button>}
          </div>

          <div className="mt-4">
            <h1 className="flex flex-wrap items-center gap-2 text-[25px] font-extrabold tracking-[-.04em] text-[#17212b] sm:text-[30px]">
              {profile.displayName}
              {profile.verified && <VerificationBadge className="h-5 w-5" type={profile.verificationType} />}
            </h1>
            <p className="mt-1 text-sm text-[#687684]">@{profile.username}</p>
            {profile.bio ? <p className="mt-4 max-w-xl whitespace-pre-wrap break-words text-sm leading-6 text-[#526170]">{profile.bio}</p> : isOwner ? <p className="mt-4 text-sm text-[#82909c]">Add a short bio to tell the community about yourself.</p> : null}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#edf0f3] pt-4 text-xs text-[#687684]">
            <span className="inline-flex items-center gap-2"><span className="text-[#1D9BF0]">✦</span> UniVerse-City Community member</span>
            {profile.verified && <span className="inline-flex items-center gap-1.5 text-[#687684]"><VerificationBadge className="h-3.5 w-3.5" type={profile.verificationType} /> Verified profile</span>}
          </div>
        </div>
      </section>

      {message && <p role="status" className="mx-4 mt-4 rounded-xl border border-[#cfe7d5] bg-[#f1faf3] px-4 py-3 text-sm text-[#287343] sm:mx-0">{message}</p>}

      {editing && isOwner && <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[#102030]/45 p-0 backdrop-blur-sm sm:items-center sm:p-5">
        <section role="dialog" aria-modal="true" aria-labelledby="edit-profile-title" className="w-full max-w-lg overflow-hidden rounded-t-[26px] bg-white shadow-2xl sm:rounded-[26px]">
          <header className="flex items-center justify-between border-b border-[#edf0f3] px-5 py-4 sm:px-7">
            <div><h2 id="edit-profile-title" className="text-lg font-extrabold text-[#17212b]">Edit profile</h2><p className="mt-0.5 text-xs text-[#82909c]">Update how people see you in Community.</p></div>
            <button type="button" onClick={closeEditor} aria-label="Close editor" className="flex h-9 w-9 items-center justify-center rounded-full text-xl text-[#687684] hover:bg-[#f2f5f7]">×</button>
          </header>
          <div className="space-y-5 px-5 py-6 sm:px-7">
            <div className="flex items-center gap-4">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-[#e9eff4] text-lg font-bold text-[#31516a]">
                {shownPhoto ? <img src={shownPhoto} alt="Profile preview" className="h-full w-full object-cover" /> : initials(profile.displayName)}
              </div>
              <div><label className="inline-flex cursor-pointer rounded-full border border-[#cfd9de] px-4 py-2 text-sm font-bold text-[#17212b] hover:bg-[#f5f8fa]">Change picture<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={event => { chooseImage(event.target.files?.[0]); event.currentTarget.value = ''; }} /></label><p className="mt-2 text-[11px] text-[#82909c]">JPG, PNG or WebP · up to 5 MB</p></div>
            </div>
            <label className="block text-xs font-bold text-[#526170]">Display name<input value={displayName} maxLength={60} onChange={event => setDisplayName(event.target.value)} className="mt-2 w-full rounded-xl border border-[#dbe2e7] px-4 py-3 text-sm font-normal text-[#17212b] outline-none focus:border-[#1D9BF0] focus:ring-2 focus:ring-[#1D9BF0]/10" /></label>
            <label className="block text-xs font-bold text-[#526170]">Bio <textarea value={bio} maxLength={160} rows={3} onChange={event => setBio(event.target.value)} placeholder="Tell the community a little about yourself…" className="mt-2 w-full resize-none rounded-xl border border-[#dbe2e7] px-4 py-3 text-sm font-normal text-[#17212b] outline-none focus:border-[#9a6a36] focus:ring-2 focus:ring-[#9a6a36]/10" /><span className="mt-1 block text-right text-[11px] font-normal text-[#82909c]">{bio.length}/160</span></label>
            <div className="rounded-xl bg-[#f5f8fa] px-4 py-3"><p className="text-[11px] font-bold uppercase tracking-wider text-[#82909c]">Username</p><p className="mt-1 text-sm font-semibold text-[#526170]">@{profile.username}</p><p className="mt-1 text-[11px] text-[#82909c]">Your username is fixed for now.</p></div>
            {error && <p role="alert" className="rounded-xl bg-[#fff1f0] px-4 py-3 text-sm text-[#b42318]">{error}</p>}
          </div>
          <footer className="flex gap-3 border-t border-[#edf0f3] px-5 py-4 sm:px-7">
            <button type="button" onClick={closeEditor} disabled={saving} className="flex-1 rounded-full border border-[#cfd9de] px-4 py-3 text-sm font-bold text-[#526170]">Cancel</button>
            <button type="button" onClick={() => void saveProfile()} disabled={saving || displayName.trim().length < 2 || bio.trim().length > 160} className="flex-1 rounded-full bg-[#172b3d] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save changes'}</button>
          </footer>
        </section>
      </div>}
    </main>
  );
}
