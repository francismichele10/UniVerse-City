'use client';

import { useState } from 'react';

export type VerificationType = 'verified' | 'founder' | 'official';

const badgeColors: Record<VerificationType, { fill: string; ring: string; label: string }> = {
  verified: { fill: '#1D9BF0', ring: '#8ECDF8', label: 'Verified account' },
  founder: { fill: '#7B8490', ring: '#C8CDD3', label: 'UniVerse-City founder' },
  official: { fill: '#8B5A32', ring: '#C99A70', label: 'Official UniVerse-City account' },
};

const badgeExplanations: Record<VerificationType, string> = {
  founder: 'This badge identifies a founder of UniVerse-City and recognizes their role in establishing the platform.',
  official: 'This is the official verification badge of the UniVerse-City account. It confirms that the account represents UniVerse-City.',
  verified: 'This badge is awarded by UniVerse-City to recognized high-profile accounts whose identities have been verified.',
};

export function VerificationBadge({
  className = 'inline-block h-4 w-4 -ml-1 align-[-0.18em] shrink-0',
  type = 'verified',
  interactive = false,
}: {
  className?: string;
  type?: VerificationType | null;
  interactive?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const resolvedType = type || 'verified';
  const colors = badgeColors[resolvedType];
  const mark = (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      focusable="false"
    >
      <circle cx="12" cy="12" r="10.5" fill={colors.fill} />
      <circle cx="12" cy="12" r="9.35" stroke={colors.ring} strokeWidth="0.8" />
      <path d="M7.25 12.15L10.35 15.2L16.85 8.85" stroke="#FFFDF8" strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  if (!interactive) {
    return <span className="inline-flex shrink-0 align-middle" aria-label={colors.label} title={colors.label}>{mark}</span>;
  }
  return (
    <span className="relative inline-flex shrink-0 align-middle">
      <button
        type="button"
        aria-label={colors.label}
        aria-expanded={open}
        title={colors.label}
        onClick={() => setOpen(value => !value)}
        onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}
        className="inline-flex cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D9BF0] focus-visible:ring-offset-2"
      >
        {mark}
      </button>
      {open && (
        <span role="status" className="absolute left-1/2 top-full z-[130] mt-2 w-64 -translate-x-1/2 rounded-xl border border-[#e2e8ee] bg-white p-3 text-left text-xs font-medium leading-5 text-[#344454] shadow-xl">
          <span className="mb-1 block text-[12px] font-extrabold text-[#17212b]">{colors.label}</span>
          {badgeExplanations[resolvedType]}
          <button type="button" onClick={() => setOpen(false)} className="mt-2 block text-[11px] font-bold text-[#1D9BF0]">Close</button>
        </span>
      )}
    </span>
  );
}
