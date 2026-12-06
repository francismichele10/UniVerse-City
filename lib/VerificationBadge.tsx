'use client';

export type VerificationType = 'verified' | 'founder' | 'official';

const badgeColors: Record<VerificationType, { fill: string; ring: string; label: string }> = {
  verified: { fill: '#1D9BF0', ring: '#8ECDF8', label: 'Verified account' },
  founder: { fill: '#7B8490', ring: '#C8CDD3', label: 'UniVerse-City founder' },
  official: { fill: '#8B5A32', ring: '#C99A70', label: 'Official UniVerse-City account' },
};

export function VerificationBadge({
  className = 'inline-block h-4 w-4 -ml-1 align-[-0.18em] shrink-0',
  type = 'verified',
}: {
  className?: string;
  type?: VerificationType | null;
}) {
  const colors = badgeColors[type || 'verified'];
  return (
    <svg
      aria-label={colors.label}
      role="img"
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
}
