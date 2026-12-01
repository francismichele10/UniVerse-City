import type { Metadata } from 'next';
import { CommunityBackButton } from '@/lib/CommunityBackButton';
import { ProjectsExperience } from '@/lib/ProjectsExperience';

export const metadata: Metadata = { title: 'Student Projects', description: 'Discover the ideas, prototypes and research built by UniVerse-City students.' };
export const dynamic = 'force-dynamic';

export default function ProjectsPage() {
  return <main id="projects-top" className="min-h-screen bg-[#faf9f6]">
    <header className="sticky top-0 z-40 border-b border-rule bg-[#fffdf9]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-8">
        <CommunityBackButton />
        <div className="min-w-0">
          <p className="font-serif text-lg font-semibold tracking-[-0.02em] text-ink sm:text-xl">UniVerse-City</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brass">Projects</p>
        </div>
      </div>
    </header>
    <ProjectsExperience />
    <footer className="border-t border-rule py-8 text-center text-xs text-muted">© {new Date().getFullYear()} UniVerse-City · Student innovation, shared.</footer>
  </main>;
}
