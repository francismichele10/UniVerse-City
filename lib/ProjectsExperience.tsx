'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '@/lib/firebaseAuth';
import { CommunityBackButton } from '@/lib/CommunityBackButton';
import { signInReader, signOutReader } from '@/lib/readerAuth';
import { ProjectCover } from '@/lib/ProjectCover';
import {
  createProject,
  getMyProjectSubmissions,
  PROJECT_CATEGORIES,
  subscribeApprovedProjects,
  subscribeProjectReaction,
  toggleProjectReaction,
  type Project,
  type ProjectCategory,
} from '@/lib/projects';

const filters = ['All Projects', ...PROJECT_CATEGORIES];
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function SearchIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 4.2 4.2"/></svg>;
}
function HeartIcon({ filled = false }: { filled?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.4 8.7c0 4.1-8.4 10-8.4 10s-8.4-5.9-8.4-10A4.6 4.6 0 0 1 12 6.1a4.6 4.6 0 0 1 8.4 2.6Z"/></svg>;
}
function dateValue(project: Project) { return project.createdAt?.toDate?.().getTime() || 0; }
function studentName(user: User) { return user.displayName?.trim() || ''; }

async function uploadFile(file: File, user: User) {
  const token = await user.getIdToken();
  if (file.type === 'application/pdf' && file.size > 4 * 1024 * 1024) {
    const start = await fetch('/api/projects/upload?action=start', {
      method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: file.type }),
    });
    if (!start.ok) throw new Error(await start.text() || 'The PDF upload could not be started.');
    const { objectKey, uploadId } = await start.json() as { objectKey: string; uploadId: string };
    const parts: Array<{ partNumber: number; etag: string }> = [];
    try {
      const chunkSize = 4 * 1024 * 1024;
      for (let offset = 0, partNumber = 1; offset < file.size; offset += chunkSize, partNumber += 1) {
        const response = await fetch('/api/projects/upload?action=part', {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream',
            'X-Object-Key': objectKey, 'X-Upload-Id': uploadId, 'X-Part-Number': String(partNumber),
          },
          body: file.slice(offset, Math.min(offset + chunkSize, file.size)),
        });
        if (!response.ok) throw new Error(await response.text() || 'A PDF upload part could not be saved.');
        parts.push(await response.json() as { partNumber: number; etag: string });
      }
      const complete = await fetch('/api/projects/upload?action=complete', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Object-Key': objectKey, 'X-Upload-Id': uploadId },
        body: JSON.stringify({ parts, size: file.size }),
      });
      if (!complete.ok) throw new Error(await complete.text() || 'The PDF upload could not be completed.');
      return (await complete.json() as { objectKey: string }).objectKey;
    } catch (error) {
      await fetch('/api/projects/upload?action=abort', {
        method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'X-Object-Key': objectKey, 'X-Upload-Id': uploadId },
      }).catch(() => undefined);
      throw error;
    }
  }
  const response = await fetch('/api/projects/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type, 'X-File-Name': file.name },
    body: file,
  });
  if (!response.ok) throw new Error(await response.text() || 'The file could not be uploaded.');
  return (await response.json() as { objectKey: string }).objectKey;
}

async function prepareCoverImage(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1440 / bitmap.width, 1000 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This image could not be prepared for upload.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('This image could not be prepared for upload.'));
    }, 'image/webp', 0.82));
    if (blob.size > 4 * 1024 * 1024) throw new Error('Please choose a smaller cover image.');
    return new File([blob], 'project-cover.webp', { type: 'image/webp' });
  } finally { bitmap.close(); }
}

export function ProjectsExperience() {
  const [items, setItems] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectsError, setProjectsError] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [submissions, setSubmissions] = useState<Project[]>([]);
  const [filter, setFilter] = useState('All Projects');
  const [sort, setSort] = useState('Most Liked');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reactionBusy, setReactionBusy] = useState<Set<string>>(() => new Set());
  const [reactionError, setReactionError] = useState('');
  const [message, setMessage] = useState('');
  const [showSubmissionPopup, setShowSubmissionPopup] = useState(false);
  const [error, setError] = useState('');
  const [liked, setLiked] = useState<string[]>([]);
  const [endorsed, setEndorsed] = useState<string[]>([]);
  const [optimisticReactionCounts, setOptimisticReactionCounts] = useState<Record<string, { baseline: number; value: number }>>({});
  const pendingReactionKeys = useRef(new Set<string>());
  const [projectReloadKey, setProjectReloadKey] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('Software');
  const [department, setDepartment] = useState('');
  const [pdf, setPdf] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');

  useEffect(() => onAuthStateChanged(auth, async (current) => {
    setUser(current);
    if (!current) { setSubmissions([]); setShowSubmissionPopup(false); return; }
    try {
      const mine = await getMyProjectSubmissions(current.uid);
      setSubmissions(mine);
      if (mine.some((project) => project.status === 'pending')) setShowSubmissionPopup(true);
      if (mine.some((project) => project.status === 'approved' || project.status === 'rejected')) {
        setMessage('Your project submission has been reviewed. See the decision below.');
      }
    } catch { setSubmissions([]); }
  }), []);

  const loadProjects = useCallback(() => {
    setProjectReloadKey((current) => current + 1);
  }, []);

  useEffect(() => {
    setProjectsLoading(true);
    setProjectsError('');
    let active = true;
    let unsubscribe = () => {};
    void subscribeApprovedProjects((rows) => {
      if (!active) return;
      setItems(rows);
      setOptimisticReactionCounts((current) => {
        let changed = false;
        const next = { ...current };
        for (const project of rows) {
          for (const [kind, field] of [['like', 'likeCount'], ['endorse', 'endorsementCount']] as const) {
            const key = `${project.id}-${kind}`;
            const optimistic = next[key];
            if (optimistic && Number(project[field]) !== optimistic.baseline) {
              delete next[key];
              changed = true;
            }
          }
        }
        return changed ? next : current;
      });
      setProjectsError('');
      setProjectsLoading(false);
    }, (loadError) => {
      if (!active) return;
      console.error('Could not load approved projects', loadError);
      setProjectsError('Projects could not load right now. Please try again shortly.');
      setProjectsLoading(false);
    }).then((stop) => { if (active) unsubscribe = stop; else stop(); })
      .catch((loadError) => {
        if (!active) return;
        console.error('Could not connect to the live project feed', loadError);
        setProjectsError('Projects could not load right now. Please try again shortly.');
        setProjectsLoading(false);
      });
    return () => { active = false; unsubscribe(); };
  }, [projectReloadKey]);

  useEffect(() => {
    if (!cover) { setCoverPreview(''); return; }
    const url = URL.createObjectURL(cover);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((project) => (filter === 'All Projects' || project.category === filter)
      && (!term || project.title.toLowerCase().includes(term)))
      .slice()
      .sort((a, b) => sort === 'Most Liked'
        ? (b.likeCount || 0) - (a.likeCount || 0)
        : sort === 'Latest' ? dateValue(b) - dateValue(a) : (b.endorsementCount || 0) - (a.endorsementCount || 0));
  }, [items, filter, sort, search]);
  const pageSize = 9;
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const shown = useMemo(() => visible.slice((page - 1) * pageSize, page * pageSize), [visible, page]);
  const pendingSubmissions = submissions.filter((project) => project.status === 'pending');

  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    let active = true;
    const unsubscribe: Array<() => void> = [];
    const updateState = (setter: typeof setLiked, projectId: string, isActive: boolean) => {
      if (!active) return;
      const kind = setter === setLiked ? 'like' : 'endorse';
      if (pendingReactionKeys.current.has(`${kind}-${projectId}`)) return;
      setter((current) => isActive
        ? current.includes(projectId) ? current : [...current, projectId]
        : current.filter((id) => id !== projectId));
    };
    for (const project of shown) {
      for (const [kind, setter] of [['like', setLiked], ['endorse', setEndorsed]] as const) {
        void subscribeProjectReaction(project.id, uid, kind, (isActive) => updateState(setter, project.id, isActive))
          .then((stop) => { if (active) unsubscribe.push(stop); else stop(); })
          .catch((reactionError) => console.error(`Could not watch project ${kind} state`, reactionError));
      }
    }
    return () => { active = false; unsubscribe.forEach((stop) => stop()); };
  }, [shown, user?.uid]);

  useEffect(() => {
    setLiked([]);
    setEndorsed([]);
  }, [user?.uid]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!user) { setError('Sign in with Google to submit a project.'); return; }
    if (!studentName(user)) { setError('Add a display name to your Google account before submitting.'); return; }
    if (!pdf || pdf.type !== 'application/pdf') { setError('Choose a PDF project document.'); return; }
    if (!cover || !['image/jpeg', 'image/png', 'image/webp'].includes(cover.type)) { setError('Choose a JPG, PNG or WebP cover image.'); return; }
    if (pdf.size > MAX_FILE_BYTES || cover.size > MAX_FILE_BYTES) { setError('Each file must be 20 MB or smaller.'); return; }
    setBusy(true);
    try {
      const preparedCover = await prepareCoverImage(cover);
      const [pdfKey, coverKey] = await Promise.all([uploadFile(pdf, user), uploadFile(preparedCover, user)]);
      await createProject({
        title: title.trim(), description: description.trim(), category,
        authorUid: user.uid, authorName: studentName(user), authorPhotoURL: user.photoURL,
        department: department.trim(), coverUrl: '', coverKey, pdfKey,
      });
      setShowSubmissionPopup(true);
      setModal(false);
      setTitle(''); setDescription(''); setDepartment(''); setPdf(null); setCover(null);
      setSubmissions(await getMyProjectSubmissions(user.uid));
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Could not submit your project.');
    } finally { setBusy(false); }
  }

  async function react(project: Project, kind: 'like' | 'endorse') {
    if (!user) { setReactionError(`Sign in with Google to ${kind === 'like' ? 'like' : 'endorse'} a project.`); return; }
    const key = `${kind}-${project.id}`;
    if (pendingReactionKeys.current.has(key)) return;
    pendingReactionKeys.current.add(key);
    const wasActive = (kind === 'like' ? liked : endorsed).includes(project.id);
    const nextActive = !wasActive;
    const field = kind === 'like' ? 'likeCount' : 'endorsementCount';
    const count = Number(project[field]) || 0;
    const optimisticCount = Math.max(0, count + (nextActive ? 1 : -1));
    setOptimisticReactionCounts((current) => ({ ...current, [key]: { baseline: count, value: optimisticCount } }));
    const setter = kind === 'like' ? setLiked : setEndorsed;
    setter((current) => nextActive
      ? current.includes(project.id) ? current : [...current, project.id]
      : current.filter((id) => id !== project.id));
    setReactionBusy((current) => new Set(current).add(key)); setReactionError('');
    try { await toggleProjectReaction(project.id, user.uid, kind); }
    catch (reactionError) {
      console.error(`Could not save project ${kind}`, reactionError);
      setOptimisticReactionCounts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      setter((current) => wasActive
        ? current.includes(project.id) ? current : [...current, project.id]
        : current.filter((id) => id !== project.id));
      const code = typeof reactionError === 'object' && reactionError && 'code' in reactionError
        ? String(reactionError.code).replace(/^firestore\//, '')
        : '';
      setReactionError(`Your ${kind === 'like' ? 'like' : 'endorsement'} could not be saved. Please try again.${code ? ` (${code})` : ''}`);
    } finally {
      pendingReactionKeys.current.delete(key);
      setReactionBusy((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
    }
  }

  return <>
    <header className="sticky top-0 z-40 border-b border-[#eeeae3] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[62px] max-w-7xl items-center gap-3 px-4 sm:px-6">
        <CommunityBackButton />
        <label className="flex h-10 min-w-0 max-w-[420px] flex-1 items-center gap-2.5 rounded-full bg-[#f3f3f1] px-4 text-[#77766f]">
          <SearchIcon /><input aria-label="Search projects" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search UniVerse-City..." className="w-full bg-transparent text-xs text-[#393a35] outline-none placeholder:text-[#8c8b84]" />
        </label>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
          {user ? <button type="button" aria-label="Sign out" title="Sign out" onClick={() => { if (window.confirm('Are you sure you want to log out?')) void signOutReader(); }} className="flex items-center gap-2 rounded-full px-2 py-1.5 text-left hover:bg-[#f5f2ec]">
            {user.photoURL ? <img src={user.photoURL} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eee8dc] text-sm font-semibold text-[#76562f]">{studentName(user).slice(0, 1) || 'S'}</span>}
            <span className="hidden max-w-[180px] truncate text-xs font-semibold text-[#44443f] sm:block">{studentName(user) || 'Google account'} · Sign out</span>
          </button> : <button onClick={() => void signInReader().catch(() => setError('Google sign-in could not be completed.'))} className="rounded-full bg-[#342b22] px-4 py-2.5 text-[11px] font-semibold text-white">Sign in with Google</button>}
        </div>
      </div>
    </header>

    <main id="projects-top" className="min-h-screen bg-[#faf9f6]">
      <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 sm:pt-5">
        <section className="relative isolate min-h-[142px] overflow-hidden rounded-xl bg-[#4b2818] text-white sm:min-h-[174px]">
          <img src="/projects-hero.jpg" alt="" className="absolute inset-y-0 right-0 -z-10 h-full w-[54%] object-cover object-center sm:w-[49%]" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#4b2818] via-[#4b2818]/95 to-[#4b2818]/10" />
          <div className="relative max-w-[580px] px-6 py-5 sm:px-7 sm:py-6">
            <h1 className="font-serif text-[39px] font-semibold leading-[1.05] tracking-[-.04em] sm:text-[46px]">Projects</h1>
            <p className="mt-2 max-w-[400px] text-[13px] leading-[1.55] text-white/90 sm:text-[14px]">Explore projects created by students. Like, endorse, and get inspired by innovative ideas.</p>
          </div>
        </section>

        <section className="pb-12 pt-4 sm:pt-5">
          {reactionError && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-[#ead3cf] bg-[#fff6f4] px-4 py-3 text-xs text-[#8e4037]">{reactionError}<button type="button" onClick={() => setReactionError('')} aria-label="Dismiss message" className="text-base leading-none">×</button></div>}
          {message && <div role="status" className="mb-4 flex items-start justify-between gap-4 rounded-lg border border-[#e8dfce] bg-[#fffaf0] px-4 py-3 text-xs leading-5 text-[#786542]">{message}<button onClick={() => setMessage('')} aria-label="Dismiss" className="text-base leading-none">×</button></div>}
          {pendingSubmissions.length > 0 && <div role="status" aria-live="polite" className="mb-5 rounded-xl border border-[#e8dfce] bg-[#fffaf0] px-5 py-4">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#987343]">Awaiting approval</p>
            <p className="mt-1 text-sm font-semibold text-[#5d472a]">Your work is waiting for admin approval.</p>
            <p className="mt-1 text-xs leading-5 text-[#786f60]">We’ll show it in Projects after the review team approves it. You can check its status below.</p>
          </div>}
          {submissions.length > 0 && <div className="mb-5 rounded-xl border border-[#e8e0d2] bg-white px-5 py-4">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#987343]">Your submissions</p>
            <div className="mt-2 divide-y divide-[#eee9df]">{submissions.map((project) => <div key={project.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span className="text-sm font-semibold text-[#393a35]">{project.title}</span><span className={`rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-wider ${project.status === 'pending' ? 'bg-[#f7f1e5] text-[#8e6d3d]' : project.status === 'approved' ? 'bg-[#edf5ed] text-[#426d48]' : 'bg-[#f7eeee] text-[#934c43]'}`}>{project.status === 'pending' ? 'Pending approval' : project.status}</span>{project.status === 'rejected' && project.rejectionReason && <p className="w-full text-xs text-[#77766f]">Note from the review team: {project.rejectionReason}</p>}</div>)}</div>
          </div>}

          <div className="flex flex-col gap-3 border-b border-[#e6e2dc] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div role="tablist" aria-label="Project categories" className="flex max-w-full overflow-x-auto rounded-lg border border-[#e5e2dd] bg-white">
              {filters.map((item) => <button key={item} role="tab" aria-selected={filter === item} onClick={() => { setFilter(item); setPage(1); }} className={`shrink-0 px-4 py-2.5 text-[11px] font-semibold ${filter === item ? 'bg-[#492819] text-white' : 'text-[#42433e] hover:bg-[#f8f6f2]'}`}>{item}</button>)}
            </div>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e5e2dd] bg-white px-3 text-[11px] font-semibold text-[#41423d]">Sort<select value={sort} onChange={(event) => setSort(event.target.value)} className="bg-transparent text-[11px] outline-none"><option>Most Liked</option><option>Latest</option><option>Most Endorsed</option></select></label>
              <a href="mailto:universecityhub@gmail.com?subject=Project%20Submission" className="flex h-10 items-center gap-2 rounded-lg bg-[#542a17] px-4 text-[11px] font-semibold text-white hover:bg-[#442214]"><span className="text-lg leading-none">＋</span> Submit a Project</a>
            </div>
          </div>

          <div className="mt-5 flex items-end justify-between"><h2 className="text-lg font-bold tracking-[-.02em] text-[#33342f]">Featured Projects</h2><span className="text-[11px] text-[#7a7b75]">{visible.length} projects</span></div>
          {shown.length > 0 ? <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((project) => <article key={project.id} className="overflow-hidden rounded-xl border border-[#e8e5df] bg-white shadow-[0_2px_7px_rgba(35,31,25,.06)]">
              <a href={`/api/projects/pdf?projectId=${encodeURIComponent(project.id)}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${project.title} project PDF`} className="group block outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#76562f]">
                <div className="relative aspect-[1.68] overflow-hidden bg-[#e8e2d7]">
                  <ProjectCover src={project.coverUrl || '/projects-hero.jpg'} alt="" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
                  <span className="absolute left-3 top-3 rounded-full bg-[#572e1b] px-2.5 py-1 text-[9px] font-bold text-white">{project.category}</span>
                  <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-3 py-1.5 text-[10px] font-semibold text-[#49301f] shadow-sm">Open project PDF ↗</span>
                </div>
                <div className="px-3.5 pb-3 pt-3.5">
                  <h3 className="min-h-[46px] text-[16px] font-bold leading-[1.35] tracking-[-.015em] text-[#2d2e29]">{project.title}</h3>
                  <p className="mt-1.5 line-clamp-2 min-h-[40px] text-[13px] leading-[1.5] text-[#575852]">{project.description}</p>
                  <div className="mt-3 flex min-w-0 items-center gap-2.5 border-t border-[#efede8] pt-3">
                    {project.authorPhotoURL ? <img src={project.authorPhotoURL} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ede7dc] text-xs font-semibold text-[#76562f]">{project.authorName.slice(0, 1)}</span>}
                    <div className="min-w-0"><p className="truncate text-[11px] font-bold text-[#343530]">{project.authorName}</p><p className="truncate text-[9px] text-[#74756f]">{project.department || 'UniVerse-City student'}</p></div>
                  </div>
                </div>
              </a>
              <div className="flex items-center gap-3 border-t border-[#efede8] px-3.5 py-2.5 text-[#4a4a44]">
                <button disabled={reactionBusy.has(`like-${project.id}`)} onClick={() => void react(project, 'like')} aria-label={`${liked.includes(project.id) ? 'Unlike' : 'Like'} ${project.title}`} aria-pressed={liked.includes(project.id)} className={`flex h-9 items-center gap-1.5 rounded-full px-1.5 text-[12px] font-semibold transition-colors disabled:cursor-wait disabled:opacity-75 ${liked.includes(project.id) ? 'text-[#a33d39]' : 'text-[#55564f] hover:text-[#a33d39]'}`}><HeartIcon filled={liked.includes(project.id)} /><span>{optimisticReactionCounts[`like-${project.id}`]?.value ?? project.likeCount ?? 0}</span></button>
                <button disabled={reactionBusy.has(`endorse-${project.id}`)} onClick={() => void react(project, 'endorse')} aria-label={`${endorsed.includes(project.id) ? 'Remove endorsement from' : 'Endorse'} ${project.title}`} aria-pressed={endorsed.includes(project.id)} className={`ml-auto flex h-9 items-center gap-2 rounded-full border px-3 text-[11px] font-semibold transition-colors disabled:cursor-wait disabled:opacity-75 ${endorsed.includes(project.id) ? 'border-[#8a6a45] bg-[#f5f0e8] text-[#684c2d]' : 'border-[#ddd8cf] bg-white text-[#55564f] hover:bg-[#f8f6f2]'}`}><span>Endorse</span><span>{optimisticReactionCounts[`endorse-${project.id}`]?.value ?? project.endorsementCount ?? 0}</span></button>
              </div>
            </article>)}
          </div> : <div className="mt-4 rounded-xl border border-[#e8e5df] bg-white px-5 py-10 text-center">
            <h3 className="text-base font-semibold text-[#343530]">{projectsLoading ? 'Loading approved projects…' : projectsError ? 'Projects could not load' : items.length ? 'No projects match your search' : 'No approved projects yet'}</h3>
            <p className="mt-2 text-xs leading-5 text-[#77766f]">{projectsError || (items.length ? 'Try another search or category.' : 'Student projects will appear here after they are approved.')}</p>
            {projectsError && <button onClick={() => void loadProjects()} className="mt-4 rounded-lg border border-[#d8d4c8] bg-white px-4 py-2 text-xs font-semibold text-[#4a4b44] hover:bg-[#f8f6f2]">Try again</button>}
          </div>}

          {totalPages > 1 && <div className="mt-7 flex items-center justify-center gap-2" aria-label="Project pages">
            <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="h-9 w-9 rounded-lg border border-[#e5e2dd] bg-white text-[#575852] disabled:opacity-40">‹</button>
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => <button key={number} onClick={() => { setPage(number); document.getElementById('projects-top')?.scrollIntoView(); }} aria-current={page === number ? 'page' : undefined} className={`h-9 min-w-9 rounded-lg px-3 text-xs font-semibold ${page === number ? 'bg-[#542a17] text-white' : 'border border-[#e5e2dd] bg-white text-[#575852]'}`}>{number}</button>)}
            <button aria-label="Next page" disabled={page === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="h-9 w-9 rounded-lg border border-[#e5e2dd] bg-white text-[#575852] disabled:opacity-40">›</button>
          </div>}

          <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-xl bg-[#f0ede6] px-5 py-6 sm:flex-row sm:px-7">
            <div><p className="text-[9px] font-bold uppercase tracking-[.17em] text-[#987343]">Have an idea to share?</p><h2 className="mt-1 text-base font-bold text-[#343530]">Show us what you’re working on.</h2><p className="mt-1 text-[11px] text-[#77766f]">Email your project details and supporting files to universecityhub@gmail.com. The team will review submissions before publication.</p></div>
            <a href="mailto:universecityhub@gmail.com?subject=Project%20Submission" className="shrink-0 rounded-lg bg-[#542a17] px-5 py-3 text-center text-[11px] font-semibold text-white hover:bg-[#442214]">Email Your Project</a>
          </div>
        </section>
      </div>
    </main>


    {showSubmissionPopup && <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#211b13]/60 px-3 py-4 backdrop-blur-sm sm:px-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSubmissionPopup(false); }}>
      <section role="alertdialog" aria-modal="true" aria-labelledby="submission-success-title" aria-describedby="submission-success-description" className="my-auto w-full max-w-lg rounded-[26px] border border-[#d9c39d] bg-[#fffdf8] p-5 shadow-2xl sm:p-8">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5e9e4] text-2xl text-[#985247] sm:h-14 sm:w-14">!</div>
        <p className="mt-4 text-center text-[10px] font-bold uppercase tracking-[.2em] text-[#a17b47]">Project status notice</p>
        <h2 id="submission-success-title" className="mt-2 text-center font-serif text-2xl leading-tight text-[#38291c] sm:text-3xl">Your work is waiting for approval.</h2>
        <p id="submission-success-description" className="mt-3 text-center text-sm leading-6 text-[#766b5c]">The review team will check your project before it appears publicly. We’ll show you the decision here when you return.</p>
        {pendingSubmissions.length > 0 && <div className="mt-5 rounded-2xl border border-[#eadfce] bg-[#faf5eb] p-4">
          <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#9a7745]">Awaiting review</p>
          <ul className="mt-2 space-y-2 text-sm leading-5 text-[#493a2a]">{pendingSubmissions.map((project) => <li key={project.id} className="flex items-start gap-2"><span className="mt-1 text-[#9a7745]">•</span><span>{project.title}</span></li>)}</ul>
        </div>}
        <button autoFocus onClick={() => setShowSubmissionPopup(false)} className="mt-6 min-h-12 w-full rounded-full bg-[#76501f] px-5 py-3 text-sm font-semibold text-white shadow-[0_4px_0_#4f3515] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#89612b] active:translate-y-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a9813f] focus-visible:ring-offset-2">Got it</button>
      </section>
    </div>}

    {modal && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}><section role="dialog" aria-modal="true" aria-labelledby="project-form-title" className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-[#fbfaf7] p-5 shadow-2xl sm:rounded-2xl sm:p-7"><div className="flex items-start justify-between"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#987343]">Student submissions</p><h2 id="project-form-title" className="mt-1 font-serif text-3xl">Post a project</h2><p className="mt-1 text-xs text-[#77766f]">Sign in with Google; your Google name and photo appear on your project.</p></div><button onClick={() => setModal(false)} aria-label="Close" className="rounded-full border border-[#ded9cf] px-3 py-1.5 text-lg">×</button></div>
      {!user && <button onClick={() => void signInReader().then(setUser).catch(() => setError('Google sign-in could not be completed.'))} className="mt-5 w-full rounded-lg border border-[#d8d4c8] bg-white px-4 py-3 text-xs font-semibold">Continue with Google</button>}
      <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-4"><label className="block text-xs font-semibold text-[#505149]">Project title<input required maxLength={100} minLength={4} value={title} onChange={(event) => setTitle(event.target.value)} className="form-field mt-1.5"/></label><label className="block text-xs font-semibold text-[#505149]">Project summary<textarea required minLength={30} maxLength={1200} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} className="form-field mt-1.5 resize-y" placeholder="What are you building, exploring or researching?"/></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-semibold text-[#505149]">Category<select value={category} onChange={(event) => setCategory(event.target.value as ProjectCategory)} className="form-field mt-1.5">{PROJECT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label><label className="block text-xs font-semibold text-[#505149]">Department<input required maxLength={100} value={department} onChange={(event) => setDepartment(event.target.value)} className="form-field mt-1.5"/></label></div>
        <label className="block text-xs font-semibold text-[#505149]">Card cover image <span className="font-normal text-[#88867e]">(JPG, PNG or WebP · up to 20 MB)</span><input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCover(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded border border-[#d8d4c8] bg-white p-2 text-xs"/>{coverPreview && <img src={coverPreview} alt="Cover preview" className="mt-3 aspect-[1.68] w-full rounded-lg object-cover"/>}</label>
        <label className="block text-xs font-semibold text-[#505149]">Project PDF <span className="font-normal text-[#88867e]">(up to 20 MB)</span><input required type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded border border-[#d8d4c8] bg-white p-2 text-xs"/></label>
        {error && <p role="alert" className="text-xs text-[#a14e43]">{error}</p>}<div className="flex justify-end gap-3 border-t border-[#e7e2d9] pt-4"><button type="button" onClick={() => setModal(false)} className="rounded-lg border border-[#d8d4c8] px-4 py-2.5 text-xs">Cancel</button><button disabled={busy || !user} className="rounded-lg bg-[#542a17] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Submitting…' : 'Submit for review'}</button></div></form>
    </section></div>}
  </>;
}

