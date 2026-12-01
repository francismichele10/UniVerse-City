'use client';

import { useEffect, useState } from 'react';
import { auth } from '@/lib/firebaseAuth';

export function ProjectCover({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [resolvedSrc, setResolvedSrc] = useState(src);
  useEffect(() => {
    if (!src.startsWith('/api/projects/')) { setResolvedSrc(src); return; }
    let objectUrl = '';
    let active = true;
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const response = await fetch(src, { headers: token ? { Authorization: `Bearer ${token}` } : undefined });
        if (!response.ok) return;
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setResolvedSrc(objectUrl);
      } catch { /* Leave the placeholder in place if a private preview cannot load. */ }
    })();
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);
  return <img src={resolvedSrc} alt={alt} className={className} loading="lazy" />;
}
