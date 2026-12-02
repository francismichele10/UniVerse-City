import type { Metadata } from 'next';
import Link from 'next/link';
import { ProjectsExperience } from '@/lib/ProjectsExperience';

export const metadata: Metadata = { title: 'Student Projects', description: 'Discover the ideas, prototypes and research built by UniVerse-City students.' };
export const dynamic = 'force-dynamic';

export default function ProjectsPage() {
  return <><ProjectsExperience /><footer className="border-t border-rule bg-[#faf9f6] px-4 py-8 text-center text-xs text-muted"><div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"><span>© {new Date().getFullYear()} UniVerse-City · Student innovation, shared.</span><Link href="/projects/privacy" className="font-semibold text-[#76501f] underline-offset-4 hover:underline">Privacy Policy</Link></div></footer></>;
}
