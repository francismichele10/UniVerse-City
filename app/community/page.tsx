import Link from 'next/link';
import type { Metadata } from 'next';
import { CommunityGate } from '@/lib/CommunityGate';
import { SiteAccountButton } from '@/lib/SiteAccountButton';

export const metadata: Metadata = {
  title: 'Community | UniVerse-City',
  description: 'Join student conversations, share ideas and talk about campus life on UniVerse-City.',
};

export const dynamic = 'force-dynamic';

const primaryLinks = [
  { href: '/', label: 'Home', icon: '⌂' },
  { href: '/community', label: 'Community', icon: '◉', active: true },
  { href: '/projects', label: 'Projects', icon: '▤' },
];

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
        <aside className="community-left-rail" aria-label="Community navigation">
          <div className="community-nav-group">
            <p className="community-rail-label">YOUR SPACE</p>
            {primaryLinks.map(item => (
              <Link key={item.href} href={item.href} className={`community-nav-link ${item.active ? 'is-active' : ''}`} aria-current={item.active ? 'page' : undefined}>
                <span className="community-nav-icon" aria-hidden="true">{item.icon}</span>
                <span>{item.label}</span>
                {item.active && <span className="community-active-dot" />}
              </Link>
            ))}
          </div>
          <div className="community-rail-card">
            <span className="community-rail-card-icon">✦</span>
            <p className="font-semibold text-slate-900">Ideas grow here.</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">Share what you're building, learn from others and find your people.</p>
            <Link href="/projects" className="community-text-link mt-3 inline-flex">Explore projects <span aria-hidden="true">↗</span></Link>
          </div>
          <div className="community-rail-footer">
            <p>UniVerse-City</p>
            <span>Connect · Create · Discover</span>
          </div>
        </aside>

        <section className="community-timeline" aria-label="Community timeline">
          <CommunityGate />
        </section>

        <aside className="community-right-rail" aria-label="Discover the community">
          <section className="community-discovery-card">
            <p className="community-rail-label">DISCOVER</p>
            <h2>Explore your interests</h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">Find conversations across the ideas and disciplines shaping tomorrow.</p>
            <div className="community-topic-list">
              <div><span className="community-topic-dot topic-blue" /><span><strong>Software</strong><small>Code, products & digital ideas</small></span></div>
              <div><span className="community-topic-dot topic-amber" /><span><strong>Energy</strong><small>Power, sustainability & systems</small></span></div>
              <div><span className="community-topic-dot topic-violet" /><span><strong>Electronics</strong><small>Circuits, devices & innovation</small></span></div>
              <div><span className="community-topic-dot topic-green" /><span><strong>Data & Analytics</strong><small>Insights, research & technology</small></span></div>
            </div>
          </section>
          <section className="community-discovery-card community-guidelines-card">
            <span className="community-guidelines-mark">✳</span>
            <h2>A better community starts with you.</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">Keep conversations thoughtful, constructive and welcoming. Give ideas room to grow.</p>
          </section>
          <p className="community-legal-line">© {new Date().getFullYear()} UniVerse-City</p>
        </aside>
      </div>
    </main>
  );
}
