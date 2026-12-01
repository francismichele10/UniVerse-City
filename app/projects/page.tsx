import type { Metadata } from 'next';
import { ProjectsExperience } from '@/lib/ProjectsExperience';

export const metadata: Metadata = { title: 'Student Projects', description: 'Discover the ideas, prototypes and research built by UniVerse-City students.' };
export const dynamic = 'force-dynamic';

export default function ProjectsPage() {
  return <><ProjectsExperience /><footer className="border-t border-rule bg-[#faf9f6] py-8 text-center text-xs text-muted">© {new Date().getFullYear()} UniVerse-City · Student innovation, shared.</footer></>;
}
