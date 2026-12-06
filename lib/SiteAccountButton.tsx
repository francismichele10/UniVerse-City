'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { User } from 'firebase/auth';
import { watchReaderAuth } from '@/lib/readerAuth';
import { getCommunityProfile, type CommunityProfile } from '@/lib/communityProfiles';

function initials(name: string) {
  return name.trim().split(/\\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'U';
}

export function SiteAccountButton() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => watchReaderAuth(currentUser => {
    setUser(currentUser);
    setProfile(null);
    setChecked(true);
    if (currentUser) {
      getCommunityProfile(currentUser.uid)
        .then(setProfile)
        .catch(() => setProfile(null));
    }
  }), []);

  if (!checked || !user) return null;

  const name = profile?.displayName || user.displayName || 'Your profile';
  const photoURL = profile?.photoURL || user.photoURL;
  const href = profile?.username ? `/community/u/${profile.username}` : '/community';

  return (
    <Link
      href={href}
      aria-label={`Open ${name} profile`}
      title={name}
      className="inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#e4e0d8] bg-white shadow-sm transition hover:border-[#9a6a36] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9a6a36] focus-visible:ring-offset-2"
    >
      {photoURL
        ? <img src={photoURL} alt="" className="h-full w-full object-cover" />
        : <span className="text-[11px] font-bold text-[#76552f]">{initials(name)}</span>}
    </Link>
  );
}
