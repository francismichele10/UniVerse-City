import Link from 'next/link';
import type { Metadata } from 'next';
import { CommunityGate } from '@/lib/CommunityGate';
import { SiteAccountButton } from '@/lib/SiteAccountButton';

export const metadata: Metadata = {
  title: 'Community | UniVerse-City',
  description: 'Join student conversations, share ideas and talk about campus life on UniVerse-City.',
};

export const dynamic = 'force-dynamic';

export default function CommunityPage() {
  return (
    <main className="community-page min-h-screen">
      <header className="community-topbar fixed inset-x-0 top-0 z-50 h-16">
        <div className="relative mx-auto flex h-16 max-w-[1440px] items-center px-3">
          <div className="absolute left-5 top-[calc(50%+12px)] -translate-y-1/2">
            <SiteAccountButton />
          </div>

        </div>
      </header>

      <div className="community-layout mx-auto">
        <section className="community-timeline" aria-label="Community timeline">
          <CommunityGate />
        </section>
      </div>
    </main>
  );
}
