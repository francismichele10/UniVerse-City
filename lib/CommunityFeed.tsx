'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import Link from 'next/link';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore/lite';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore/lite';
import { db } from '@/lib/firebase';
import {
  COMMUNITY_POST_MAX_LENGTH, getCommunityPosts, publishCommunityPost,
  removeCommunityPost, type CommunityPost,
} from '@/lib/community';
import { signInReader, watchReaderAuth } from '@/lib/readerAuth';
import { formatRelativeTime } from '@/lib/date';
import { getCommunityProfile, type CommunityProfile } from '@/lib/communityProfiles';
import { VerificationBadge } from '@/lib/VerificationBadge';
import { SiteAccountButton } from '@/lib/SiteAccountButton';

type CommunityComment = {
  id: string; text: string; authorUid: string; authorName: string;
  authorPhotoURL: string | null; parentId: string | null; createdAt: unknown;
};

function formatXTime(value: unknown) {
  const raw = value as { toDate?: () => Date; seconds?: number } | Date | string | number | null;
  const date = raw instanceof Date ? raw : raw && typeof raw === 'object' && 'toDate' in raw && typeof raw.toDate === 'function' ? raw.toDate() : raw && typeof raw === 'object' && 'seconds' in raw ? new Date(Number(raw.seconds || 0) * 1000) : raw ? new Date(raw as string | number) : null;
  if (!date || Number.isNaN(date.getTime())) return 'now';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 7 * 86400) return `${Math.floor(seconds / 86400)}d`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'U';
}

function Avatar({ name, photoURL, size = 'normal' }: { name: string; photoURL?: string | null; size?: 'normal' | 'small' | 'post' }) {
  const sizeClass = size === 'post' ? 'h-9 w-9' : size === 'small' ? 'h-8 w-8' : 'h-11 w-11';
  return photoURL
    ? <img src={photoURL} alt="" className={`${sizeClass} shrink-0 rounded-full object-cover`} />
    : <div className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-[#eee8dc] text-xs font-semibold text-[#76562f]`}>{initials(name)}</div>;
}

export function CommunityFeed() {
  const [user, setUser] = useState<User | null>(null);
  const userRef = useRef<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [unavailableQuoteIds, setUnavailableQuoteIds] = useState<string[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageKey, setImageKey] = useState('');
  const [keyboardInset, setKeyboardInset] = useState(0);
  const [imagePreview, setImagePreview] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [quotedPost, setQuotedPost] = useState<CommunityPost | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [openPostMenu, setOpenPostMenu] = useState<string | null>(null);
  const [reportingPost, setReportingPost] = useState<CommunityPost | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [notice, setNotice] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [pendingLikeIds, setPendingLikeIds] = useState<string[]>([]);
  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [quoteCounts, setQuoteCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [profiles, setProfiles] = useState<Record<string, CommunityProfile>>({});
  const [ownProfile, setOwnProfile] = useState<CommunityProfile | null>(null);
  const [activePost, setActivePost] = useState<CommunityPost | null>(null);
  const [focusCommentInput, setFocusCommentInput] = useState(false);

  // Push the in-app conversation history entry synchronously with the tap.
  // Doing this in an effect leaves a small race where the back button can run
  // before the entry exists and send the visitor out of Community.
  const conversationHistoryRef = useRef(false);
  const openComments = (post: CommunityPost, focusInput = false) => {
    if (!conversationHistoryRef.current) {
      window.history.pushState({ ...(window.history.state || {}), communityConversation: true }, '', '#conversation');
      conversationHistoryRef.current = true;
    }
    setActivePost(post);
    setFocusCommentInput(focusInput);
  };

  const openQuotedPost = async (postId: string) => {
    try {
      const snapshot = await getDoc(doc(db, 'communityPosts', postId));
      if (!snapshot.exists()) {
        setUnavailableQuoteIds(ids => ids.includes(postId) ? ids : [...ids, postId]);
        return;
      }
      openComments({ id: snapshot.id, ...snapshot.data() } as CommunityPost);
    } catch {
      setUnavailableQuoteIds(ids => ids.includes(postId) ? ids : [...ids, postId]);
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      if (!conversationHistoryRef.current) return;
      conversationHistoryRef.current = false;
      setActivePost(null);
      setFocusCommentInput(false);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const closeComments = () => {
    if (conversationHistoryRef.current && window.history.state?.communityConversation) {
      window.history.back();
      return;
    }
    conversationHistoryRef.current = false;
    setActivePost(null);
    setFocusCommentInput(false);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };

  const loadFirstPage = useCallback(async () => {
    setLoading(true); setError('');
    const startedAt = Date.now();
    try {
      const result = await getCommunityPosts();
      setPosts(result.posts); setCursor(result.cursor); setHasMore(result.hasMore);

      // Render the timeline as soon as the posts arrive. Counts and the
      // signed-in reader's like state are secondary and must never delay it.
      const remainingSkeletonTime = Math.max(0, 1800 - (Date.now() - startedAt));
      if (remainingSkeletonTime) await new Promise(resolve => window.setTimeout(resolve, remainingSkeletonTime));
      setLoading(false);

      void Promise.allSettled([
        ...result.posts.map(async post => {
          const [likes, comments, quotes] = await Promise.all([
            getDocs(collection(db, 'communityPosts', post.id, 'likes')),
            getDocs(collection(db, 'communityPosts', post.id, 'comments')),
            getDocs(query(collection(db, 'communityPosts'), where('status', '==', 'published'), where('quotePost.id', '==', post.id))),
          ]);
          return { id: post.id, likes: likes.size, comments: comments.size, quotes: quotes.size };
        }),
      ]).then(rows => {
        const nextLikes: Record<string, number> = {};
        const nextComments: Record<string, number> = {};
        const nextQuotes: Record<string, number> = {};
        rows.forEach(row => {
          if (row.status === 'fulfilled') {
            nextLikes[row.value.id] = row.value.likes;
            nextComments[row.value.id] = row.value.comments;
            nextQuotes[row.value.id] = row.value.quotes;
          } else console.error('Community post counts could not be loaded:', row.reason);
        });
        setLikeCounts(current => ({ ...current, ...nextLikes }));
        setCommentCounts(current => ({ ...current, ...nextComments }));
        setQuoteCounts(current => ({ ...current, ...nextQuotes }));
      });

      const currentUser = userRef.current;
      if (currentUser) {
        void Promise.allSettled(result.posts.map(async post =>
          (await getDoc(doc(db, 'communityPosts', post.id, 'likes', currentUser.uid))).exists() ? post.id : null
        )).then(rows => {
          setLikedIds(rows.flatMap(row => row.status === 'fulfilled' && row.value ? [row.value] : []));
        });
      } else setLikedIds([]);
    } catch (err) {
      console.error('Community feed request failed:', err);
      const code = (err as { code?: string })?.code;
      setError(code === 'failed-precondition'
        ? 'The Community feed needs a Firestore index. Please contact the site administrator.'
        : code === 'permission-denied'
          ? 'Access to Community posts was denied. Please check the Firestore security rules.'
          : 'We couldn’t load the community posts. Please refresh and try again.');
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = watchReaderAuth(currentUser => {
      userRef.current = currentUser;
      setUser(currentUser); setAuthChecked(true);
      if (currentUser) getCommunityProfile(currentUser.uid).then(setOwnProfile).catch(() => setOwnProfile(null));
      else setOwnProfile(null);    });
    return () => unsubscribe();
  }, []);

  useEffect(() => { void loadFirstPage(); }, [loadFirstPage]);

  useEffect(() => {
    if (!composerOpen) { setKeyboardInset(0); return; }
    const viewport = window.visualViewport;
    const updateInset = () => {
      const visibleHeight = viewport?.height ?? window.innerHeight;
      const offsetTop = viewport?.offsetTop ?? 0;
      setKeyboardInset(Math.max(0, Math.round(window.innerHeight - visibleHeight - offsetTop)));
    };
    updateInset();
    viewport?.addEventListener('resize', updateInset);
    viewport?.addEventListener('scroll', updateInset);
    window.addEventListener('resize', updateInset);
    return () => {
      viewport?.removeEventListener('resize', updateInset);
      viewport?.removeEventListener('scroll', updateInset);
      window.removeEventListener('resize', updateInset);
    };
  }, [composerOpen]);

  useEffect(() => {
    let active = true;
    const quoteIds = Array.from(new Set(posts.map(post => post.quotePost?.id).filter((id): id is string => Boolean(id))));
    Promise.all(quoteIds.map(async id => {
      try {
        const snapshot = await getDoc(doc(db, 'communityPosts', id));
        return snapshot.exists() ? null : id;
      } catch {
        return id;
      }
    })).then(results => {
      if (active) setUnavailableQuoteIds(current => Array.from(new Set([...current, ...results.filter((id): id is string => Boolean(id))])));
    }).catch(() => {});
    return () => { active = false; };
  }, [posts]);

  useEffect(() => {
    let active = true;
    const ids = Array.from(new Set(posts.flatMap(post => [post.authorUid, post.quotePost?.authorUid].filter((uid): uid is string => Boolean(uid))))).filter(uid => !profiles[uid]);
    if (ids.length) Promise.all(ids.map(async uid => [uid, await getCommunityProfile(uid)] as const)).then(rows => {
      if (!active) return;
      setProfiles(current => { const next = { ...current }; rows.forEach(([uid, profile]) => { if (profile) next[uid] = profile; }); return next; });
    }).catch(() => {});
    return () => { active = false; };
  }, [posts, profiles]);

  async function handleSignIn() {
    setSigningIn(true); setError('');
    try { await signInReader(); }
    catch { setError('Google sign-in was closed or couldn’t be opened. You can try again.'); }
    finally { setSigningIn(false); }
  }

  async function deleteCommunityImage(key: string) {
    if (!user || !key) return;
    const token = await user.getIdToken();
    const response = await fetch(`/api/community/media?key=${encodeURIComponent(key)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok && response.status !== 404) throw new Error(await response.text() || 'Could not remove the image from Cloudflare R2.');
  }

  async function handlePublish() {
    if (!user) { await handleSignIn(); return; }
    if (!ownProfile || !text.trim() || publishing) return;
    setPublishing(true); setError('');
    try {
      let uploadedImageUrl = imageUrl;
      if (imagePreview && !uploadedImageUrl) throw new Error('Please wait for the image upload to finish.');
      await publishCommunityPost({ text, authorUid: user.uid, authorName: ownProfile.displayName, authorPhotoURL: ownProfile.photoURL, imageUrl: uploadedImageUrl || null, imageKey: imageKey || null, quotePost: quotedPost ? { id: quotedPost.id, text: quotedPost.text, authorUid: quotedPost.authorUid, authorName: quotedPost.authorName, authorPhotoURL: quotedPost.authorPhotoURL } : null });
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setText(''); setImageUrl(''); setImageKey(''); setImagePreview(''); setQuotedPost(null); setComposerOpen(false); await loadFirstPage();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      setError(code === 'permission-denied'
        ? 'Your account currently has a Community posting restriction. If you think this is a mistake, contact the UniVerse-City team.'
        : 'Your post couldn’t be published. Please try again.');
    } finally { setPublishing(false); }
  }

  async function handleImageSelect(file?: File) {
    if (!file) return;
    if (!user) { await handleSignIn(); return; }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPG, PNG or WebP image.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Images must be 5 MB or smaller.'); return; }
    setUploadingImage(true); setError('');
    const preview = URL.createObjectURL(file);
    try {
      if (imageKey) await deleteCommunityImage(imageKey);
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImageKey('');
      setImageUrl('');
      setImagePreview(preview);
      const token = await user.getIdToken();
      const response = await fetch('/api/community/media?kind=post', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type },
        body: file,
      });
      if (!response.ok) throw new Error(await response.text() || 'Image upload failed.');
      const uploaded = await response.json() as { key: string; url: string };
      setImageUrl(uploaded.url);
      setImageKey(uploaded.key);
    } catch (err) {
      URL.revokeObjectURL(preview);
      setImagePreview('');
      setImageUrl('');
      setImageKey('');
      setError((err as Error).message || 'Image upload failed.');
    } finally { setUploadingImage(false); }
  }

  async function removeSelectedImage() {
    if (imageKey) {
      try { await deleteCommunityImage(imageKey); }
      catch (err) { setError((err as Error).message || 'Could not remove this image.'); return; }
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageKey(''); setImageUrl(''); setImagePreview('');
  }

  async function handleLike(postId: string) {
    if (!user) { await handleSignIn(); return; }
    if (pendingLikeIds.includes(postId)) return;

    const ref = doc(db, 'communityPosts', postId, 'likes', user.uid);
    const wasLiked = likedIds.includes(postId);
    const shouldLike = !wasLiked;

    // Update the interface immediately; Firestore confirmation happens in the background.
    setPendingLikeIds(ids => [...ids, postId]);
    setLikedIds(ids => shouldLike ? [...ids, postId] : ids.filter(id => id !== postId));
    setLikeCounts(counts => ({
      ...counts,
      [postId]: Math.max(0, (counts[postId] || 0) + (shouldLike ? 1 : -1)),
    }));
    setError('');

    try {
      // Reconcile against Firestore before writing so stale local state never
      // turns a create into a forbidden update (or deletes a missing like).
      const existingLike = await getDoc(ref);
      if (shouldLike && !existingLike.exists()) {
        await setDoc(ref, { uid: user.uid, createdAt: serverTimestamp() });
      } else if (!shouldLike && existingLike.exists()) {
        await deleteDoc(ref);
      }
    } catch (err) {
      console.error('Community post like failed:', err);
      setLikedIds(ids => wasLiked ? [...new Set([...ids, postId])] : ids.filter(id => id !== postId));
      setLikeCounts(counts => ({
        ...counts,
        [postId]: Math.max(0, (counts[postId] || 0) + (wasLiked ? 1 : -1)),
      }));
      const code = (err as { code?: string })?.code || 'unknown';
      const message = (err as { message?: string })?.message || 'No additional error details were provided.';
      setError(`Could not update this like (${code}): ${message}`);
    } finally {
      setPendingLikeIds(ids => ids.filter(id => id !== postId));
    }
  }

  async function handleReport() {
    if (!user) { await handleSignIn(); return; }
    if (!reportingPost || !reportReason.trim() || submittingReport) return;
    setSubmittingReport(true); setError('');
    try {
      await addDoc(collection(db, 'communityPosts', reportingPost.id, 'reports'), {
        reporterUid: user.uid, reason: reportReason.trim().slice(0, 500), status: 'open', createdAt: serverTimestamp(),
      });
      setReportingPost(null); setReportReason('');
      setNotice('Thank you. This content has been sent to the administrators for review.');
    } catch { setError('Your report could not be submitted. Please try again.'); }
    finally { setSubmittingReport(false); }
  }

  async function handleEditPost() {
    if (!user || !editingPost || !text.trim() || publishing) return;
    const updatedText = text.trim();
    setPublishing(true); setError('');
    try {
      await updateDoc(doc(db, 'communityPosts', editingPost.id), { text: updatedText, editedAt: serverTimestamp() });
      setPosts(current => current.map(post => post.id === editingPost.id ? { ...post, text: updatedText, editedAt: new Date() } : post));
      setComposerOpen(false); setEditingPost(null); setText('');
      setNotice('Your post has been updated.');
    } catch (err) {
      console.error('Community post edit failed:', err);
      const code = (err as { code?: string })?.code;
      setError(code === 'permission-denied'
        ? 'Firestore blocked this edit. The latest firestore.rules must be published in Firebase Console before post editing will work.'
        : 'Your post could not be edited. Please try again.');
    }
    finally { setPublishing(false); }
  }
  async function handleDelete(postId: string) {
    if (!confirm('Delete this post?')) return;
    setDeletingId(postId); setError('');
    const deletedPost = posts.find(post => post.id === postId);
    try {
      await removeCommunityPost(postId);
      setPosts(current => current.filter(post => post.id !== postId));
      setLikeCounts(current => { const next = { ...current }; delete next[postId]; return next; });
      setCommentCounts(current => { const next = { ...current }; delete next[postId]; return next; });

      // A quote is a published post in its own right. Once it is deleted,
      // refresh the original post's count from Firestore so the number can
      // never remain inflated or drift after repeated deletions.
      const originalPostId = deletedPost?.quotePost?.id;
      if (originalPostId) {
        setQuoteCounts(current => ({
          ...current,
          [originalPostId]: Math.max(0, (current[originalPostId] || 0) - 1),
        }));
        try {
          const remainingQuotes = await getDocs(query(
            collection(db, 'communityPosts'),
            where('status', '==', 'published'),
            where('quotePost.id', '==', originalPostId),
          ));
          setQuoteCounts(current => ({ ...current, [originalPostId]: remainingQuotes.size }));
        } catch (countError) {
          console.error('Could not refresh quote count after deletion:', countError);
        }
      }
    } catch { setError('That post could not be deleted.'); }
    finally { setDeletingId(null); }
  }

  async function handleLoadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true); setError('');
    try {
      const result = await getCommunityPosts(cursor);
      setPosts(current => [...current, ...result.posts]); setCursor(result.cursor); setHasMore(result.hasMore);
      const counts = await Promise.all(result.posts.map(async post => {
        const [likes, comments, quotes] = await Promise.all([
          getDocs(collection(db, 'communityPosts', post.id, 'likes')),
          getDocs(collection(db, 'communityPosts', post.id, 'comments')),
          getDocs(query(collection(db, 'communityPosts'), where('status', '==', 'published'), where('quotePost.id', '==', post.id))),
        ]);
        return [post.id, likes.size, comments.docs.filter(item => !item.data().parentId).length, quotes.size] as const;
      }));
      setLikeCounts(current => ({ ...current, ...Object.fromEntries(counts.map(([id, likes]) => [id, likes])) }));
      setCommentCounts(current => ({ ...current, ...Object.fromEntries(counts.map(([id, , comments]) => [id, comments])) }));
      setQuoteCounts(current => ({ ...current, ...Object.fromEntries(counts.map(([id, , , quotes]) => [id, quotes])) }));
    } catch { setError('Couldn’t load more posts. Please try again.'); }
    finally { setLoadingMore(false); }
  }

  async function handleShare(post: CommunityPost) {
    const url = `${window.location.origin}/community#post-${post.id}`;
    try {
      if (navigator.share) await navigator.share({ title: 'UniVerse-City Community', text: post.text, url });
      else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setError('Post link copied. You can now share it.');
      } else window.prompt('Copy this post link:', url);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') setError('This post could not be shared right now.');
    }
  }

  return (
    <div className="min-h-screen bg-[#fbf6ec]">
      {!activePost && <header className="sticky top-0 z-[80] border-b border-[#e8dfd0] bg-[#fffdf9]/95 shadow-[0_1px_3px_rgba(60,42,20,0.05)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-4 sm:px-6">
          
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-bold tracking-tight text-[#3e2b19]">UniVerse-City Community</h1>
            <p className="text-[11px] leading-4 text-[#8a7965]">Campus conversations, ideas and voices</p>
          </div>
        </div>
      </header>}
      <main className="mx-auto max-w-3xl px-4 pb-28 pt-4 sm:px-6 sm:pt-4">
        {notice && <p role="status" className="mb-4 rounded-xl border border-[#d8c7aa] bg-[#f6efdf] px-4 py-3 text-sm text-[#65491f]">{notice}<button type="button" onClick={() => setNotice('')} className="ml-2 font-semibold underline">Dismiss</button></p>}
        {error && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

        {loading ? <div aria-label="Loading Community posts" aria-busy="true" className="divide-y divide-[#edf0f3] bg-white">
          {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex animate-pulse items-start gap-3 px-4 py-5 sm:px-5">
            <div className="h-10 w-10 shrink-0 rounded-full bg-[#edf0f3]" />
            <div className="min-w-0 flex-1 space-y-3 pt-1">
              <div className="h-3 w-2/5 rounded-full bg-[#edf0f3]" />
              <div className="h-3 w-full rounded-full bg-[#f1f3f5]" />
              <div className="h-3 w-4/5 rounded-full bg-[#f1f3f5]" />
              <div className="mt-4 h-3 w-3/5 rounded-full bg-[#f5f6f7]" />
            </div>
          </div>)}
        </div>
          : posts.length === 0 ? <div className="rounded-[24px] border border-dashed border-[#d8c7aa] bg-[#fffaf2] px-5 py-14 text-center"><p className="font-serif text-2xl text-[#3e2b19]">It’s quiet in here. For now.</p><p className="mt-2 text-sm leading-6 text-[#81786c]">Be the first to start a conversation with other students.</p></div>
          : <div className="space-y-0">
            {posts.map(post => <article id={`post-${post.id}`} key={post.id} onClick={() => openComments(post)} className="scroll-mt-24 flex cursor-pointer items-start gap-3 border-b border-gray-100 bg-white px-4 py-6 transition-colors hover:bg-[#fcfcfc] sm:scroll-mt-20 sm:px-5 sm:py-7">
              {profiles[post.authorUid]?.username ? <Link href={`/community/u/${profiles[post.authorUid].username}`} aria-label={`Open ${profiles[post.authorUid].displayName} profile`} onClick={event => event.stopPropagation()} className="shrink-0 rounded-full"><Avatar name={profiles[post.authorUid]?.displayName || post.authorName} photoURL={profiles[post.authorUid]?.photoURL || post.authorPhotoURL} size="post"/></Link> : <Avatar name={profiles[post.authorUid]?.displayName || post.authorName} photoURL={profiles[post.authorUid]?.photoURL || post.authorPhotoURL} size="post"/>}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1">
                    {profiles[post.authorUid]?.username ? <Link href={`/community/u/${profiles[post.authorUid].username}`} onClick={event => event.stopPropagation()} className="min-w-0 max-w-[55%] shrink truncate text-[14px] font-bold text-gray-900 hover:underline">{profiles[post.authorUid]?.displayName || post.authorName}</Link> : <span className="min-w-0 max-w-[55%] shrink truncate text-[14px] font-bold text-gray-900">{post.authorName}</span>}
                    {profiles[post.authorUid]?.verified && <VerificationBadge className="h-3.5 w-3.5 shrink-0" type={profiles[post.authorUid]?.verificationType}/>}
                    <span className="min-w-0 flex-1 truncate text-[12px] text-gray-500">
                      @{profiles[post.authorUid]?.username || post.authorUid.slice(0, 8)} · {formatXTime(post.createdAt)}
                    </span>
                  </div>
                  <div className="relative shrink-0" onClick={event => event.stopPropagation()}>
                    <button type="button" onClick={() => setOpenPostMenu(current => current === post.id ? null : post.id)} aria-label="Post options" aria-expanded={openPostMenu === post.id} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100" title="More options"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button>
                    {openPostMenu === post.id && <div className="absolute right-0 top-6 z-20 min-w-32 overflow-hidden rounded-lg border border-gray-100 bg-white py-1 shadow-lg">
                      {user?.uid === post.authorUid ? <>
                        <button type="button" onClick={() => { setEditingPost(post); setText(post.text); setComposerOpen(true); setOpenPostMenu(null); }} className="block w-full px-4 py-2.5 text-left text-sm text-gray-700 hover:bg-gray-50">Edit post</button>
                        <button type="button" onClick={() => { setOpenPostMenu(null); void handleDelete(post.id); }} className="block w-full px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50">Delete post</button>
                      </> : <button type="button" onClick={() => { if (!user) { setOpenPostMenu(null); void handleSignIn(); return; } setReportingPost(post); setReportReason(''); setOpenPostMenu(null); }} className="block w-full px-4 py-2.5 text-left text-sm text-red-600 hover:bg-red-50">Report</button>}
                    </div>}
                  </div>
                </div>

                <p className="community-post-text mt-2.5 whitespace-pre-wrap break-words text-[14px] leading-5 text-gray-900">{post.text}</p>
                {post.imageUrl && <img src={post.imageUrl} alt="Post attachment — open discussion" style={{ width: "100%", height: "auto", maxHeight: 420 }} className="mt-3 cursor-pointer rounded-2xl border border-gray-100 object-cover" />}
                {post.quotePost && <div role={unavailableQuoteIds.includes(post.quotePost.id) ? undefined : "button"} tabIndex={unavailableQuoteIds.includes(post.quotePost.id) ? undefined : 0} aria-label="Open original post and its replies" onClick={event => { event.stopPropagation(); if (!unavailableQuoteIds.includes(post.quotePost!.id)) void openQuotedPost(post.quotePost!.id); }} onKeyDown={event => { if ((event.key === "Enter" || event.key === " ") && !unavailableQuoteIds.includes(post.quotePost!.id)) { event.preventDefault(); event.stopPropagation(); void openQuotedPost(post.quotePost!.id); } }} className={`mt-3 rounded-2xl border border-gray-200 p-3 ${unavailableQuoteIds.includes(post.quotePost.id) ? 'bg-gray-50' : 'cursor-pointer transition-colors hover:bg-gray-50'}`}>{unavailableQuoteIds.includes(post.quotePost.id) ? <p className="text-[13px] leading-[18px] text-gray-500">This Post is Unavailable</p> : <><div className="flex flex-wrap items-center gap-1">{profiles[post.quotePost.authorUid]?.username ? <Link href={`/community/u/${profiles[post.quotePost.authorUid].username}`} onClick={event => event.stopPropagation()} className="text-xs font-semibold text-gray-700 hover:underline">{profiles[post.quotePost.authorUid]?.displayName || post.quotePost.authorName}</Link> : <p className="text-xs font-semibold text-gray-700">{post.quotePost.authorName}</p>}{profiles[post.quotePost.authorUid]?.verified && <VerificationBadge className="h-3.5 w-3.5 shrink-0" type={profiles[post.quotePost.authorUid]?.verificationType}/>}<span className="truncate text-[11px] text-gray-500">@{profiles[post.quotePost.authorUid]?.username || post.quotePost.authorUid.slice(0,8)}</span></div><p className="community-quote-text mt-1 whitespace-pre-wrap text-[13px] leading-[18px] text-gray-800">{post.quotePost.text}</p><p className="mt-2 text-[11px] font-medium text-[#1d9bf0]">View original post · replies</p></>}</div>}
                {Boolean(post.editedAt) && <span className="mt-0.5 inline-block text-[11px] text-gray-500">Edited</span>}

                <div onClick={event => event.stopPropagation()} className="mt-3 flex items-center justify-between px-1 pr-2 pt-0.5 text-gray-500 sm:mt-3">
                  <button type="button" onClick={event => { openComments(post, true); event.currentTarget.blur(); }} aria-label="View comments and write a comment" className="inline-flex min-h-8 items-center gap-2 rounded-full px-1.5 text-gray-500 hover:text-[#1D9BF0]"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11.5a8 8 0 0 1-8 8H5l1.7-3.1A8 8 0 1 1 20 11.5Z"/></svg><span className="text-[12px]">{commentCounts[post.id] || 0}</span></button>
                  <button type="button" onClick={event => { event.stopPropagation(); setQuotedPost(post); setText(''); setImageUrl(''); setImageKey(''); setImagePreview(''); setComposerOpen(true); }} aria-label="Quote this post" title="Quote this post" className="inline-flex min-h-8 items-center gap-2 rounded-full px-1.5 text-gray-500 transition-colors hover:text-[#9a6a36]"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4M21 6H9a6 6 0 0 0-6 6v1M7 22l-4-4 4-4M3 18h12a6 6 0 0 0 6-6v-1"/></svg><span className="text-[12px]">{quoteCounts[post.id] || 0}</span></button>
                  <button type="button" onClick={event => { void handleLike(post.id); event.currentTarget.blur(); }} aria-pressed={likedIds.includes(post.id)} disabled={pendingLikeIds.includes(post.id)} aria-label={likedIds.includes(post.id) ? 'Unlike post' : 'Like post'} style={{ WebkitTapHighlightColor: 'transparent' }} className={`inline-flex min-h-8 items-center gap-2 rounded-full px-1.5 outline-none focus:outline-none focus-visible:outline-none ${likedIds.includes(post.id) ? 'text-[#F91880]' : 'text-gray-500'}`}><svg viewBox="0 0 24 24" className="h-4 w-4" fill={likedIds.includes(post.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7"><path d="M20.8 8.8c0 5.1-8.8 11-8.8 11s-8.8-5.9-8.8-11A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.6Z" strokeLinecap="round" strokeLinejoin="round"/></svg><span className="text-[12px]">{likeCounts[post.id] || 0}</span></button>
                  <button type="button" onClick={() => void handleShare(post)} aria-label="Share post" className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-full px-1.5 text-gray-500 hover:text-[#1D9BF0]"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M14 5l7 7-7 7M21 12H9a6 6 0 0 0-6 6"/></svg></button>
                </div>
                {user?.uid === post.authorUid && deletingId === post.id && <p className="mt-1 text-[11px] text-gray-500">Deleting post…</p>}
                {activePost?.id === post.id && <CommentDrawer post={post} user={user} ownProfile={ownProfile} focusInput={focusCommentInput} onClose={closeComments} onSignIn={handleSignIn} onOpenQuotedPost={openQuotedPost} onCommentAdded={() => setCommentCounts(current => ({ ...current, [post.id]: (current[post.id] || 0) + 1 }))}/>}
              </div>
            </article>)}
          </div>}

        {!loading && hasMore && <div className="pt-7 text-center"><button onClick={() => void handleLoadMore()} disabled={loadingMore} className="rounded-full border border-[#d8c7aa] bg-[#fffaf2] px-6 py-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#5f4324] hover:border-[#a9813f] disabled:opacity-60">{loadingMore ? 'Loading…' : 'Load more posts'}</button></div>}
        <footer className="mt-10 border-t border-[#dfd0b8] pt-5 text-center">
          <p className="font-serif text-sm tracking-wide text-[#76501f]">UniVerse-City</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-[#9a8b76]">Every voice has a story</p>
        </footer>
      </main>

      {authChecked && !activePost && !composerOpen && <nav aria-label="Community quick actions" className="community-floating-nav fixed bottom-[max(22px,env(safe-area-inset-bottom))] left-1/2 z-[80] flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#e5eaf0] bg-white/95 px-3 py-2 shadow-[0_10px_35px_rgba(23,43,61,.20)] backdrop-blur-xl">
        <button type="button" onClick={() => {
          if (!user) { void handleSignIn(); return; }
          if (!ownProfile) return;
          setEditingPost(null); setText(''); setComposerOpen(true);
        }} aria-label="Create a post" title="Create a post"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1D9BF0] text-white shadow-sm transition hover:bg-[#1688d2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D9BF0] focus-visible:ring-offset-2">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
        </button>
        <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#e5eaf0] bg-[#f7f9fb]">
          {user ? <SiteAccountButton /> : <button type="button" onClick={() => void handleSignIn()} aria-label="Sign in to open your profile" className="flex h-11 w-11 items-center justify-center rounded-full text-[#536471] hover:bg-[#edf2f6]"><svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20c.8-4 3.3-6 7.5-6s6.7 2 7.5 6"/></svg></button>}
        </div>
      </nav>}

      {composerOpen && <div className="community-compose-sheet fixed inset-0 z-[90] flex h-[100dvh] flex-col bg-white text-[#0f1419]" role="dialog" aria-modal="true" aria-labelledby="compose-title">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#eff3f4] px-4">
          <button type="button" onClick={() => { if (imageKey) void deleteCommunityImage(imageKey).catch(console.error); if (imagePreview) URL.revokeObjectURL(imagePreview); setComposerOpen(false); setEditingPost(null); setText(''); setImageUrl(''); setImageKey(''); setImagePreview(''); setQuotedPost(null); }} className="text-[15px] text-[#0f1419]">Cancel</button>
          <h2 id="compose-title" className="sr-only">{editingPost ? 'Edit post' : 'Create post'}</h2>
          <button type="button" onClick={() => void (editingPost ? handleEditPost() : handlePublish())} disabled={!text.trim() || publishing || uploadingImage} className="rounded-full bg-[#1D9BF0] px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{publishing ? 'Posting…' : editingPost ? 'Save' : 'Post'}</button>
        </div>
        <div className="flex min-h-0 flex-1 gap-3 overflow-y-auto px-4 py-4">
          <Avatar name={ownProfile?.displayName || 'You'} photoURL={ownProfile?.photoURL} size="post" />
          <div className="min-w-0 flex-1">
            <textarea autoFocus value={text} onChange={event => setText(event.target.value.slice(0, COMMUNITY_POST_MAX_LENGTH))} onInput={event => { event.currentTarget.style.height = "auto"; event.currentTarget.style.height = `${event.currentTarget.scrollHeight}px`; }} maxLength={COMMUNITY_POST_MAX_LENGTH} placeholder="What's happening?" className="community-compose-input min-h-[180px] w-full resize-none border-0 bg-transparent p-0 text-[15px] leading-[21px] text-[#0f1419] outline-none placeholder:text-[#536471]" />
            {imagePreview && <div className="relative mt-3"><img src={imagePreview} alt="Selected upload preview" className="max-h-[360px] w-full rounded-2xl object-cover" /><button type="button" onClick={() => void removeSelectedImage()} aria-label="Remove image" className="absolute right-2 top-2 rounded-full bg-black/70 px-3 py-1 text-sm text-white">×</button>{uploadingImage && <p className="mt-1 text-xs text-[#536471]">Uploading image…</p>}</div>}
            {quotedPost && <div className="mt-3 overflow-hidden rounded-2xl border border-[#cfd9de] p-3"><div className="flex items-center justify-between"><span className="flex min-w-0 items-center gap-1 text-sm font-bold">{profiles[quotedPost.authorUid]?.displayName || quotedPost.authorName}{profiles[quotedPost.authorUid]?.verified && <VerificationBadge className="h-3.5 w-3.5 shrink-0" type={profiles[quotedPost.authorUid]?.verificationType}/>}<span className="truncate text-[11px] font-normal text-[#536471]">@{profiles[quotedPost.authorUid]?.username || quotedPost.authorUid.slice(0,8)}</span></span><button type="button" onClick={() => setQuotedPost(null)} className="text-xs text-[#536471]">Remove</button></div><p className="community-quote-text mt-1 line-clamp-4 whitespace-pre-wrap text-[13px] leading-[18px] text-[#536471]">{quotedPost.text}</p></div>}
          </div>
        </div>
        <div style={{ marginBottom: keyboardInset ? `${keyboardInset}px` : undefined }} className="sticky bottom-0 flex shrink-0 items-center justify-between border-t border-[#eff3f4] bg-white px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <label className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#1D9BF0] hover:bg-[#e8f5fd]" aria-label="Add image"><svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg><input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={event => { void handleImageSelect(event.target.files?.[0]); event.currentTarget.value=''; }} /></label>
          <div className="relative flex h-8 w-8 items-center justify-center"><svg viewBox="0 0 36 36" className="h-8 w-8 -rotate-90"><circle cx="18" cy="18" r="15" fill="none" stroke="#eff3f4" strokeWidth="3"/><circle cx="18" cy="18" r="15" fill="none" stroke={text.length > 260 ? '#F4212E' : '#1D9BF0'} strokeWidth="3" strokeLinecap="round" strokeDasharray={94.25} strokeDashoffset={94.25 * (1 - text.length / COMMUNITY_POST_MAX_LENGTH)} /></svg><span className="absolute text-[9px] text-[#536471]">{COMMUNITY_POST_MAX_LENGTH - text.length}</span></div>
        </div>
      </div>}

      {reportingPost && <div className="fixed inset-0 z-[95] flex items-end justify-center bg-[#211b13]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-5">
        <section role="dialog" aria-modal="true" aria-labelledby="report-title" className="w-full rounded-t-2xl border border-[#e5ddce] bg-[#fffdf9] p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl">
          <div className="flex items-center justify-between"><h2 id="report-title" className="font-serif text-xl text-[#3e2b19]">Report this post</h2><button type="button" onClick={() => setReportingPost(null)} aria-label="Close report form" className="text-2xl text-[#857969]">×</button></div>
          <p className="mt-2 text-sm leading-6 text-[#81786c]">Tell the administrators why you think this content should be reviewed.</p>
          <textarea autoFocus value={reportReason} onChange={event => setReportReason(event.target.value.slice(0, 500))} maxLength={500} rows={5} placeholder="Enter your reason for reporting…" className="mt-4 w-full resize-y rounded-xl border border-[#eadfce] bg-white p-3 text-sm leading-6 text-[#30251b] outline-none focus:border-[#a9813f]"/>
          <div className="mt-1 flex items-center justify-between text-xs text-[#978b7a]"><span>Please provide a clear reason.</span><span>{reportReason.length}/500</span></div>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setReportingPost(null)} className="rounded-full px-4 py-2.5 text-sm text-[#76501f] hover:bg-[#f7efe3]">Cancel</button><button type="button" onClick={() => void handleReport()} disabled={!reportReason.trim() || submittingReport} className="rounded-full bg-[#76501f] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40">{submittingReport ? 'Sending…' : 'Report'}</button></div>
        </section>
      </div>}

    </div>
  );
}

function CommentDrawer({ post, user, ownProfile, focusInput, onClose, onSignIn, onOpenQuotedPost, onCommentAdded }: {
  post: CommunityPost; user: User | null; ownProfile: CommunityProfile | null; focusInput: boolean;
  onClose: () => void; onSignIn: () => Promise<void>; onOpenQuotedPost: (id: string) => Promise<void>; onCommentAdded: () => void;
}) {
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [commentProfiles, setCommentProfiles] = useState<Record<string, CommunityProfile>>({});
  const [commentLikes, setCommentLikes] = useState<Record<string, number>>({});
  const [myLikes, setMyLikes] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityComment | null>(null);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const [visualViewportBox, setVisualViewportBox] = useState({ height: 0, top: 0 });
  const [quotedSourceUnavailable, setQuotedSourceUnavailable] = useState(false);

  // Mobile browsers resize the visual viewport when the keyboard opens.
  // Track it so the conversation and reply composer stay inside the visible area.
  useEffect(() => {
    const viewport = window.visualViewport;
    const updateViewport = () => setVisualViewportBox({
      height: Math.round(viewport?.height || window.innerHeight),
      top: Math.round(viewport?.offsetTop || 0),
    });
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);
  useEffect(() => {
    if (!focusInput || !user) return;
    const timer = window.setTimeout(() => {
      const input = commentInputRef.current;
      if (!input) return;
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: 'nearest', behavior: 'instant' as ScrollBehavior });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [focusInput, user]);

  const loadComments = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, 'communityPosts', post.id, 'comments'), orderBy('createdAt', 'asc')));
      const rows = snap.docs.map(item => ({ id: item.id, ...item.data() } as CommunityComment));
      setComments(rows);
      const authorIds = Array.from(new Set([post.authorUid, ...(post.quotePost ? [post.quotePost.authorUid] : []), ...rows.map(item => item.authorUid)])).filter(uid => !commentProfiles[uid]);
      if (authorIds.length) {
        const profiles = await Promise.all(authorIds.map(async uid => [uid, await getCommunityProfile(uid)] as const));
        setCommentProfiles(current => {
          const next = { ...current };
          profiles.forEach(([uid, profile]) => { if (profile) next[uid] = profile; });
          return next;
        });
      }
      const counts = await Promise.all(rows.map(async item => {
        const likes = await getDocs(collection(db, 'communityPosts', post.id, 'comments', item.id, 'likes'));
        return [item.id, likes.size] as const;
      }));
      setCommentLikes(Object.fromEntries(counts));
      if (user) {
        const liked = await Promise.all(rows.map(async item => (await getDoc(doc(db, 'communityPosts', post.id, 'comments', item.id, 'likes', user.uid))).exists() ? item.id : null));
        setMyLikes(liked.filter((id): id is string => Boolean(id)));
      }
    } catch { setError('Comments could not be loaded. Please try again.'); }
    finally { setLoading(false); }
  }, [post.id, user]);

  useEffect(() => { void loadComments(); }, [loadComments]);
  useEffect(() => {
    let active = true;
    if (!post.quotePost?.id) {
      setQuotedSourceUnavailable(false);
      return () => { active = false; };
    }
    getDoc(doc(db, 'communityPosts', post.quotePost.id)).then(snapshot => {
      if (active) setQuotedSourceUnavailable(!snapshot.exists());
    }).catch(() => {
      // A deleted or no-longer-readable source must not expose stale cached text.
      if (active) setQuotedSourceUnavailable(true);
    });
    return () => { active = false; };
  }, [post.quotePost?.id]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const roots = useMemo(() => comments.filter(comment => !comment.parentId), [comments]);
  const replies = useMemo(() => comments.filter(comment => Boolean(comment.parentId)), [comments]);

  async function submitComment() {
    if (!user) { await onSignIn(); return; }
    if (!ownProfile || !draft.trim() || sending) return;
    setSending(true); setError('');
    try {
      await addDoc(collection(db, 'communityPosts', post.id, 'comments'), {
        text: draft.trim().slice(0, 1000), authorUid: user.uid, authorName: ownProfile.displayName,
        authorPhotoURL: ownProfile.photoURL, parentId: replyTo?.id || null, createdAt: serverTimestamp(),
      });
      onCommentAdded();
      setDraft(''); setReplyTo(null); await loadComments();
    } catch { setError('Your comment could not be published. Please try again.'); }
    finally { setSending(false); }
  }

  async function toggleCommentLike(comment: CommunityComment) {
    if (!user) { await onSignIn(); return; }
    const ref = doc(db, 'communityPosts', post.id, 'comments', comment.id, 'likes', user.uid);
    const liked = myLikes.includes(comment.id);
    setMyLikes(current => liked ? current.filter(id => id !== comment.id) : [...current, comment.id]);
    setCommentLikes(current => ({ ...current, [comment.id]: Math.max(0, (current[comment.id] || 0) + (liked ? -1 : 1)) }));
    try { if (liked) await deleteDoc(ref); else await setDoc(ref, { uid: user.uid, createdAt: serverTimestamp() }); }
    catch { setError('Your like could not be saved.'); void loadComments(); }
  }

  function renderComment(comment: CommunityComment, isReply = false) {
    const children = replies.filter(reply => reply.parentId === comment.id);
    const profile = commentProfiles[comment.authorUid];
    const liked = myLikes.includes(comment.id);
    return <div key={comment.id} className={isReply ? "border-l border-[#cfd9de] pl-3 sm:pl-4" : "border-b border-[#eff3f4]"}>
      <div className={isReply ? "flex gap-2.5 py-3" : "flex gap-3 px-4 py-4 sm:px-5"}>
        <div className="shrink-0">
          {profile?.username ? <Link href={`/community/u/${profile.username}`} className="block rounded-full"><Avatar name={profile.displayName || comment.authorName} photoURL={profile.photoURL || comment.authorPhotoURL} size="small"/></Link> : <Avatar name={comment.authorName} photoURL={comment.authorPhotoURL} size="small"/>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[13px]">
            <span className="max-w-[65%] truncate font-bold text-[#0f1419]">{profile?.displayName || comment.authorName}</span>
            {profile?.verified && <VerificationBadge className="h-3.5 w-3.5 shrink-0" type={profile.verificationType}/>}
            <span className="min-w-0 truncate text-[#536471]">@{profile?.username || comment.authorUid.slice(0,8)}</span>
            <span className="text-[#536471]">·</span><span className="text-[#536471]">{formatRelativeTime(comment.createdAt)}</span>
          </div>
          <p className="mt-1 whitespace-pre-wrap break-words text-[14px] leading-[1.5] text-[#0f1419]">{comment.text}</p>
          <div className="mt-2 flex items-center gap-7 text-[12px] text-[#536471]">
            {!isReply && <button type="button" onClick={() => { setReplyTo(comment); setDraft(''); commentInputRef.current?.focus(); }} className="font-medium transition hover:text-[#1d9bf0]">Reply</button>}
            <button type="button" onClick={event => { void toggleCommentLike(comment); event.currentTarget.blur(); }} aria-label={liked ? "Unlike reply" : "Like reply"} aria-pressed={liked} style={{ WebkitTapHighlightColor: 'transparent' }} className={`inline-flex items-center gap-1.5 outline-none focus:outline-none focus-visible:outline-none ${liked ? "text-[#f91880]" : "text-[#536471]"}`}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 8.8c0 5.1-8.8 11-8.8 11s-8.8-5.9-8.8-11A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.6Z"/></svg>
              {commentLikes[comment.id] > 0 && <span>{commentLikes[comment.id]}</span>}
            </button>
          </div>
        </div>
      </div>
      {children.length > 0 && <div className="ml-7 sm:ml-8">{children.map(reply => renderComment(reply, true))}</div>}
    </div>;
  }

  return <section role="dialog" aria-modal="true" aria-label="Post conversation" style={visualViewportBox.height ? { top: visualViewportBox.top, height: visualViewportBox.height } : undefined} className="fixed inset-x-0 top-0 z-[70] flex justify-center overflow-hidden bg-white text-[#0f1419]">
    <div className="flex h-full min-h-0 w-full max-w-[680px] flex-col border-x border-[#eff3f4] bg-white">
      <header className="z-10 flex h-14 shrink-0 items-center gap-7 border-b border-[#eff3f4] bg-white/95 px-4 backdrop-blur sm:px-5">
        <button type="button" onClick={onClose} aria-label="Back to community" className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-[#0f1419] transition hover:bg-[#eff3f4]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
        </button>

      </header>

      <div className="community-conversation-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: "touch" }}>
        <article className="px-4 pb-5 pt-5 sm:px-5 sm:pt-6">
          <div className="flex items-start gap-3">
            <Avatar name={post.authorName} photoURL={post.authorPhotoURL} size="post"/>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5">
                <span className="truncate text-[15px] font-bold text-[#0f1419]">{commentProfiles[post.authorUid]?.displayName || post.authorName}</span>
                {commentProfiles[post.authorUid]?.verified && <VerificationBadge className="h-4 w-4 shrink-0" type={commentProfiles[post.authorUid]?.verificationType}/>}
                <span className="truncate text-[13px] text-[#536471]">@{commentProfiles[post.authorUid]?.username || post.authorUid.slice(0,8)} · {formatXTime(post.createdAt)}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap break-words text-[16px] leading-[1.55] text-[#0f1419]">{post.text}</p>
              {post.quotePost && <div role={quotedSourceUnavailable ? undefined : "button"} tabIndex={quotedSourceUnavailable ? undefined : 0} aria-label="Open original post and its replies" onClick={() => { if (!quotedSourceUnavailable) void onOpenQuotedPost(post.quotePost!.id); }} onKeyDown={event => { if ((event.key === "Enter" || event.key === " ") && !quotedSourceUnavailable) { event.preventDefault(); void onOpenQuotedPost(post.quotePost!.id); } }} className={`mt-3 rounded-2xl border border-[#cfd9de] p-3 ${quotedSourceUnavailable ? "bg-gray-50" : "cursor-pointer transition-colors hover:bg-gray-50"}`}>{quotedSourceUnavailable ? <p className="text-sm text-[#536471]">This Post is Unavailable</p> : <><div className="flex flex-wrap items-center gap-1 text-sm font-semibold text-[#0f1419]">{commentProfiles[post.quotePost.authorUid]?.displayName || post.quotePost.authorName}{commentProfiles[post.quotePost.authorUid]?.verified && <VerificationBadge className="h-3.5 w-3.5 shrink-0" type={commentProfiles[post.quotePost.authorUid]?.verificationType}/>}<span className="text-xs font-normal text-[#536471]">@{commentProfiles[post.quotePost.authorUid]?.username || post.quotePost.authorUid.slice(0,8)}</span></div><p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-[#536471]">{post.quotePost.text}</p><p className="mt-2 text-[11px] font-medium text-[#1d9bf0]">View original post · replies</p></>}</div>}
              {post.imageUrl && <img src={post.imageUrl} alt="Post attachment" style={{ width: "100%", height: "auto", maxHeight: "70vh", objectFit: "contain" }} className="mt-4 block rounded-2xl border border-[#eff3f4]"/>}
            </div>
          </div>
          <div className="mt-5 border-b border-[#eff3f4] pb-4 text-[12px] text-[#536471]">{formatRelativeTime(post.createdAt)}</div>
        </article>

        <div className="border-b border-[#eff3f4] px-4 py-3 sm:px-5">
          <h3 className="text-[15px] font-bold text-[#0f1419]">Replies{comments.length > 0 && <span className="ml-1.5 font-medium text-[#536471]">· {comments.length}</span>}</h3>
        </div>
        {loading ? <p className="px-5 py-12 text-center text-sm text-[#536471]">Loading replies…</p>
          : roots.length ? <div>{roots.map(comment => renderComment(comment))}</div>
          : <div className="px-5 py-12 text-center"><p className="text-[15px] font-semibold text-[#0f1419]">No replies yet</p><p className="mt-1 text-[13px] text-[#536471]">Be the first to reply to this post.</p></div>}
        {error && <p role="alert" className="px-4 py-3 text-sm text-red-600">{error}</p>}
      </div>

      <div className="shrink-0 border-t border-[#eff3f4] bg-white px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-3 sm:px-5">
        {replyTo && <div className="mb-2 flex items-center justify-between px-1 text-xs text-[#536471]"><span>Replying to <strong className="text-[#0f1419]">{replyTo.authorName}</strong></span><button onClick={() => setReplyTo(null)} className="font-semibold text-[#1d9bf0]">Cancel</button></div>}
        <div className="flex items-end gap-2.5">
          <Avatar name={ownProfile?.displayName || user?.displayName || 'You'} photoURL={ownProfile?.photoURL || user?.photoURL} size="small"/>
          <div className="flex min-h-11 min-w-0 flex-1 items-center rounded-[22px] bg-[#f0f3f4] px-4 py-1.5 focus-within:bg-white focus-within:ring-1 focus-within:ring-[#1d9bf0]">
            <textarea ref={commentInputRef} id="community-comment-input" value={draft} onChange={event => setDraft(event.target.value.slice(0,1000))} onKeyDown={event => { if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void submitComment();} }} rows={1} placeholder={replyTo ? 'Write your reply' : 'Post your reply'} className="max-h-24 min-h-7 w-full resize-none border-0 bg-transparent py-1.5 text-[14px] leading-5 text-[#0f1419] outline-none placeholder:text-[#536471]"/>
          </div>
          <button type="button" onClick={() => void submitComment()} disabled={!draft.trim() || sending} className="mb-0.5 flex h-10 shrink-0 items-center justify-center rounded-full bg-[#1d9bf0] px-4 text-[13px] font-bold text-white transition hover:bg-[#1a8cd8] disabled:cursor-not-allowed disabled:opacity-40">{sending ? '…' : 'Reply'}</button>
        </div>
      </div>
    </div>
  </section>;;
}