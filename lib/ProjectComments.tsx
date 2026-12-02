'use client';

import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '@/lib/firebaseAuth';
import { addProjectComment, getProjectComments, type ProjectComment } from '@/lib/projects';
import { signInReader } from '@/lib/readerAuth';

export function ProjectComments({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    getProjectComments(projectId)
      .then((rows) => { if (active) setComments(rows); })
      .catch(() => { if (active) setError('Comments could not be loaded. Please try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, projectId]);

  async function submitComment() {
    if (!user) {
      try { setUser(await signInReader()); }
      catch { setError('Google sign-in could not be completed.'); }
      return;
    }
    const authorName = user.displayName?.trim();
    if (!authorName) { setError('Add a display name to your Google account before commenting.'); return; }
    if (!text.trim()) return;
    setPosting(true); setError('');
    try {
      await addProjectComment(projectId, user.uid, authorName, text.trim(), user.photoURL);
      setText('');
      setComments(await getProjectComments(projectId));
    } catch (commentError) {
      const code = typeof commentError === 'object' && commentError && 'code' in commentError ? String(commentError.code) : '';
      setError(code.includes('permission-denied') ? 'You need to sign in with a Google account to comment.' : 'Your comment could not be posted. Please try again.');
    } finally { setPosting(false); }
  }

  return <div className="border-t border-[#efede8] px-3.5 py-3">
    <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="text-xs font-semibold text-[#76562f] hover:underline">{open ? 'Hide comments' : 'Comments'}{comments.length ? ` (${comments.length})` : ''}</button>
    {open && <div className="mt-3 space-y-3">
      {loading ? <p className="text-xs text-[#77766f]">Loading comments…</p> : comments.length ? <div className="max-h-56 space-y-3 overflow-y-auto">{comments.map((comment) => <div key={comment.id} className="flex gap-2.5">
        {comment.authorPhotoURL ? <img src={comment.authorPhotoURL} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" /> : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ede7dc] text-[10px] font-semibold text-[#76562f]">{comment.authorName.slice(0, 1)}</span>}
        <div className="min-w-0 flex-1 rounded-lg bg-[#f8f6f2] px-3 py-2"><p className="text-[11px] font-semibold text-[#343530]">{comment.authorName}</p><p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-[#575852]">{comment.text}</p><p className="mt-1 text-[9px] text-[#929087]">{comment.createdAt?.toDate?.().toLocaleString() || 'Just now'}</p></div>
      </div>)}</div> : <p className="text-xs text-[#77766f]">No comments yet. Start the conversation.</p>}
      {user ? <div className="flex items-end gap-2"><textarea value={text} onChange={(event) => setText(event.target.value)} rows={2} maxLength={500} placeholder="Write a comment…" className="min-w-0 flex-1 resize-y rounded-lg border border-[#e5e2dd] bg-white px-3 py-2 text-xs outline-none focus:border-[#9b805a]" /><button type="button" onClick={() => void submitComment()} disabled={posting || !text.trim()} className="shrink-0 rounded-lg bg-[#542a17] px-3 py-2.5 text-[10px] font-semibold text-white disabled:opacity-50">{posting ? 'Posting…' : 'Post'}</button></div> : <button type="button" onClick={() => void submitComment()} className="rounded-lg border border-[#d8d4c8] bg-white px-3 py-2 text-[10px] font-semibold text-[#4a4b44]">Sign in to comment</button>}
      {error && <p role="alert" className="text-[10px] text-[#a14e43]">{error}</p>}
    </div>}
  </div>;
}
