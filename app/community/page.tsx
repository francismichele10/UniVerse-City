import Link from 'next/link';
import type { Metadata } from 'next';
import { CommunityGate } from '@/lib/CommunityGate';

export const metadata: Metadata = {
  title: 'Community | UniVerse-City',
  description: 'Join student conversations, share ideas and talk about campus life on UniVerse-City.',
};

export const dynamic = 'force-dynamic';

export default function CommunityPage() {
  return (
    <main className="community-page min-h-screen">
      <div className="community-layout mx-auto">
        <section className="community-timeline" aria-label="Community timeline">
          <CommunityGate />
        </section>
      </div>
    </main>
  );
}
