import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { doc, getDoc } from 'firebase/firestore/lite';
import { db } from '@/lib/firebase';
import { CommunityProfileView } from '@/lib/CommunityProfileView';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ username: string }> };
type StudentProfile = { uid: string; displayName: string; username: string; photoURL: string | null; photoKey?: string | null; verified: boolean; verificationType?: 'verified' | 'founder' | 'official' | null };

const findProfile = cache(async (username: string): Promise<StudentProfile | null> => {
  const key = username.toLowerCase();
  const reservation = await getDoc(doc(db, 'communityUsernames', key));
  if (!reservation.exists()) return null;
  const uid = String(reservation.data().uid || '');
  if (!uid) return null;
  const profile = await getDoc(doc(db, 'communityProfiles', uid));
  return profile.exists() ? ({ uid, ...profile.data() } as StudentProfile) : null;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const profile = await findProfile(username);
  return { title: profile ? `${profile.displayName} (@${profile.username}) · Community` : 'Student profile · Community' };
}
export default async function StudentProfilePage({ params }: Props) {
  const { username } = await params;
  const profile = await findProfile(username);
  if (!profile) return <main className="mx-auto max-w-3xl px-5 py-16"><h1 className="font-serif text-3xl text-ink">Profile not found</h1><p className="mt-2 text-sm text-muted">This username may not exist.</p><Link href="/community" className="mt-5 inline-block text-sm underline">Back to Community</Link></main>;
  return <CommunityProfileView initialProfile={profile} />;
}
