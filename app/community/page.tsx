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
      <header className="community-topbar sticky top-0 z-40 h-12">
        <div className="relative mx-auto flex h-12 max-w-[1440px] items-center px-3">
          <div className="absolute left-3 top-1/2 -translate-y-1/2">
            <SiteAccountButton />
          </div>
          <Link href="/" aria-label="UniVerse-City home" className="community-brand-mark absolute left-1/2 top-1/2 grid h-8 w-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#172b3d] text-white no-underline">
            U
          </Link>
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
