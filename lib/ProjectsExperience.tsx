'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDocs, query, where } from 'firebase/firestore/lite';
import { auth } from '@/lib/firebaseAuth';
import { db } from '@/lib/firebase';
import { CommunityBackButton } from '@/lib/CommunityBackButton';
import { signInReader, signOutReader } from '@/lib/readerAuth';
import { ProjectCover } from '@/lib/ProjectCover';
import {
  addProjectComment,
  createProject,
  getApprovedProjects,
  getMyProjectSubmissions,
  getProjectComments,
  PROJECT_CATEGORIES,
  toggleEndorsement,
  type Project,
  type ProjectCategory,
  type ProjectComment,
} from '@/lib/projects';

const sampleProjects: Project[] = [
  { id: 'sample-1', title: 'Smart Obstacle Avoiding Robot Car', description: 'An Arduino-powered robot that detects obstacles using ultrasonic sensors and avoids collisions automatically.', category: 'Electronics', authorUid: 'sample', authorName: 'Selby Benard', authorPhotoURL: null, department: 'Electrical & Electronics Eng.', coverUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=85', status: 'approved', endorsementCount: 128, commentCount: 24 },
  { id: 'sample-2', title: 'Personal Portfolio Website', description: 'A responsive personal portfolio website showcasing my projects, skills, and experience as an engineering student.', category: 'Software', authorUid: 'sample', authorName: 'Selby Benard', authorPhotoURL: null, department: 'Electrical & Electronics Eng.', coverUrl: 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=85', status: 'approved', endorsementCount: 96, commentCount: 15 },
  { id: 'sample-3', title: 'Solar-Powered Phone Charging Station', description: 'A portable solar energy system that stores power in a battery and charges phones using USB outputs.', category: 'Energy', authorUid: 'sample', authorName: 'Selby Benard', authorPhotoURL: null, department: 'Electrical & Electronics Eng.', coverUrl: 'https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=900&q=85', status: 'approved', endorsementCount: 76, commentCount: 12 },
];

const filters = ['All Projects', ...PROJECT_CATEGORIES];
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function SearchIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.8" cy="10.8" r="6.7"/><path d="m16 16 4.2 4.2"/></svg>;
}
function HeartIcon({ filled = false }: { filled?: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.4 8.7c0 4.1-8.4 10-8.4 10s-8.4-5.9-8.4-10A4.6 4.6 0 0 1 12 6.1a4.6 4.6 0 0 1 8.4 2.6Z"/></svg>;
}
function CommentIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11.4a7.4 7.4 0 0 1-7.8 7.4 8 8 0 0 1-3.2-.7L4 20l1.4-4a7 7 0 0 1-.8-3.3 7.5 7.5 0 0 1 7.8-7.4 7.4 7.4 0 0 1 7.6 6.1Z"/></svg>;
}
function ShareIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 5h5v5M19 5l-8.5 8.5"/><path d="M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>;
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
  const [user, setUser] = useState<User | null>(null);
  const [submissions, setSubmissions] = useState<Project[]>([]);
  const [filter, setFilter] = useState('All Projects');
  const [sort, setSort] = useState('Most Liked');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [commentsFor, setCommentsFor] = useState<Project | null>(null);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [commentDraft, setCommentDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [endorsed, setEndorsed] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('Software');
  const [department, setDepartment] = useState('');
  const [pdf, setPdf] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState('');

  useEffect(() => onAuthStateChanged(auth, async (current) => {
    setUser(current);
    if (!current) { setSubmissions([]); return; }
    try {
      const mine = await getMyProjectSubmissions(current.uid);
      setSubmissions(mine);
      if (mine.some((project) => project.status === 'approved' || project.status === 'rejected')) {
        setMessage('Your project submission has been reviewed. See the decision below.');
      }
    } catch { setSubmissions([]); }
  }), []);

  useEffect(() => {
    let active = true;
    void getApprovedProjects().then((rows) => { if (active) setItems(rows); }).catch(() => { if (active) setItems([]); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) { setEndorsed([]); return; }
    void getDocs(query(collection(db, 'projects'), where('status', '==', 'approved'))).then(async (snapshot) => {
      const ids = await Promise.all(snapshot.docs.map(async (project) => {
        const own = await getDocs(query(collection(db, 'projects', project.id, 'endorsements'), where('uid', '==', user.uid)));
        return own.empty ? '' : project.id;
      }));
      setEndorsed(ids.filter(Boolean));
    }).catch(() => setEndorsed([]));
  }, [user]);

  useEffect(() => {
    if (!cover) { setCoverPreview(''); return; }
    const url = URL.createObjectURL(cover);
    setCoverPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [cover]);

  const visible = useMemo(() => {
    const rows = items.length ? items : sampleProjects;
    const term = search.trim().toLowerCase();
    return rows.filter((project) => (filter === 'All Projects' || project.category === filter)
      && (!term || `${project.title} ${project.description} ${project.authorName} ${project.department}`.toLowerCase().includes(term)))
      .slice()
      .sort((a, b) => sort === 'Most Liked'
        ? (b.endorsementCount || 0) - (a.endorsementCount || 0)
        : sort === 'Latest' ? dateValue(b) - dateValue(a) : (b.commentCount || 0) - (a.commentCount || 0));
  }, [items, filter, sort, search]);
  const pageSize = 9;
  const totalPages = Math.max(1, Math.ceil(visible.length / pageSize));
  const shown = visible.slice((page - 1) * pageSize, page * pageSize);
  const showingSamples = items.length === 0;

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
      setMessage('Your project is submitted and waiting for admin review. We’ll show the decision here when you return.');
      setModal(false);
      setTitle(''); setDescription(''); setDepartment(''); setPdf(null); setCover(null);
      setSubmissions(await getMyProjectSubmissions(user.uid));
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : 'Could not submit your project.');
    } finally { setBusy(false); }
  }

  async function endorse(project: Project) {
    if (project.id.startsWith('sample-')) { setMessage('This is a sample card. Endorsements are available on approved student projects.'); return; }
    if (!user) { setError('Sign in with Google to endorse a project.'); return; }
    const active = endorsed.includes(project.id);
    setEndorsed(active ? endorsed.filter((id) => id !== project.id) : [...endorsed, project.id]);
    setItems((current) => current.map((item) => item.id === project.id ? { ...item, endorsementCount: Math.max(0, (item.endorsementCount || 0) + (active ? -1 : 1)) } : item));
    try { await toggleEndorsement(project.id, user.uid, active); }
    catch {
      setEndorsed(active ? [...endorsed, project.id] : endorsed.filter((id) => id !== project.id));
      setError('Could not save that endorsement. Please try again.');
    }
  }

  async function openComments(project: Project) {
    if (project.id.startsWith('sample-')) { setMessage('This is a sample card. Discussions are available on approved student projects.'); return; }
    setCommentsFor(project); setCommentDraft(''); setError('');
    try { setComments(await getProjectComments(project.id)); } catch { setComments([]); }
  }

  async function postComment() {
    if (!user) { setError('Sign in with Google to comment on a project.'); return; }
    if (!studentName(user)) { setError('Add a display name to your Google account before commenting.'); return; }
    if (!commentDraft.trim() || !commentsFor) return;
    setBusy(true); setError('');
    try {
      await addProjectComment(commentsFor.id, user.uid, studentName(user), commentDraft, user.photoURL);
      setCommentDraft(''); setComments(await getProjectComments(commentsFor.id));
    } catch (commentError) { setError(commentError instanceof Error ? commentError.message : 'Could not post this comment.'); }
    finally { setBusy(false); }
  }

  return <>
    <header className="sticky top-0 z-40 border-b border-[#eeeae3] bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-[62px] max-w-7xl items-center gap-3 px-4 sm:px-6">
        <CommunityBackButton />
        <label className="flex h-10 min-w-0 max-w-[420px] flex-1 items-center gap-2.5 rounded-full bg-[#f3f3f1] px-4 text-[#77766f]">
          <SearchIcon /><input aria-label="Search projects" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search UniVerse-City..." className="w-full bg-transparent text-xs text-[#393a35] outline-none placeholder:text-[#8c8b84]" />
        </label>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-4">
          {user ? <button type="button" onClick={() => void signOutReader()} className="flex items-center gap-2 rounded-full px-2 py-1.5 text-left hover:bg-[#f5f2ec]">
            {user.photoURL ? <img src={user.photoURL} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#eee8dc] text-sm font-semibold text-[#76562f]">{studentName(user).slice(0, 1) || 'S'}</span>}
            <span className="hidden max-w-[140px] truncate text-xs font-semibold text-[#44443f] sm:block">{studentName(user) || 'Google account'}</span>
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
          {message && <div role="status" className="mb-4 flex items-start justify-between gap-4 rounded-lg border border-[#e8dfce] bg-[#fffaf0] px-4 py-3 text-xs leading-5 text-[#786542]">{message}<button onClick={() => setMessage('')} aria-label="Dismiss" className="text-base leading-none">×</button></div>}
          {submissions.length > 0 && <div className="mb-5 rounded-xl border border-[#e8e0d2] bg-white px-5 py-4">
            <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#987343]">Your submissions</p>
            <div className="mt-2 divide-y divide-[#eee9df]">{submissions.map((project) => <div key={project.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5"><span className="text-sm font-semibold text-[#393a35]">{project.title}</span><span className={`rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-wider ${project.status === 'pending' ? 'bg-[#f7f1e5] text-[#8e6d3d]' : project.status === 'approved' ? 'bg-[#edf5ed] text-[#426d48]' : 'bg-[#f7eeee] text-[#934c43]'}`}>{project.status === 'pending' ? 'In review' : project.status}</span>{project.status === 'rejected' && project.rejectionReason && <p className="w-full text-xs text-[#77766f]">Note from the review team: {project.rejectionReason}</p>}</div>)}</div>
          </div>}

          <div className="flex flex-col gap-3 border-b border-[#e6e2dc] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div role="tablist" aria-label="Project categories" className="flex max-w-full overflow-x-auto rounded-lg border border-[#e5e2dd] bg-white">
              {filters.map((item) => <button key={item} role="tab" aria-selected={filter === item} onClick={() => { setFilter(item); setPage(1); }} className={`shrink-0 px-4 py-2.5 text-[11px] font-semibold ${filter === item ? 'bg-[#492819] text-white' : 'text-[#42433e] hover:bg-[#f8f6f2]'}`}>{item}</button>)}
            </div>
            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <label className="flex h-10 items-center gap-2 rounded-lg border border-[#e5e2dd] bg-white px-3 text-[11px] font-semibold text-[#41423d]">Sort<select value={sort} onChange={(event) => setSort(event.target.value)} className="bg-transparent text-[11px] outline-none"><option>Most Liked</option><option>Latest</option><option>Most Endorsed</option></select></label>
              <button onClick={() => { setError(''); setModal(true); }} className="flex h-10 items-center gap-2 rounded-lg bg-[#542a17] px-4 text-[11px] font-semibold text-white hover:bg-[#442214]"><span className="text-lg leading-none">＋</span> Post a Project</button>
            </div>
          </div>

          <div className="mt-5 flex items-end justify-between"><h2 className="text-lg font-bold tracking-[-.02em] text-[#33342f]">Featured Projects</h2><span className="text-[11px] text-[#7a7b75]">{visible.length} projects</span></div>
          {showingSamples && <p className="mt-3 rounded-lg border border-[#e8dfce] bg-[#fffaf0] px-4 py-2.5 text-[11px] leading-5 text-[#786542]">Preview projects: names, photos and counts are examples. Student project actions will be available on approved projects.</p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((project) => <article key={project.id} className="overflow-hidden rounded-xl border border-[#e8e5df] bg-white shadow-[0_2px_7px_rgba(35,31,25,.06)]">
              <div className="relative aspect-[1.68] overflow-hidden bg-[#e8e2d7]">
                <ProjectCover src={project.coverUrl || '/projects-hero.jpg'} alt="" className="h-full w-full object-cover" />
                <span className="absolute left-3 top-3 rounded-full bg-[#572e1b] px-2.5 py-1 text-[9px] font-bold text-white">{project.category}</span>
              </div>
              <div className="px-3.5 pb-3 pt-3.5">
                <h3 className="min-h-[46px] text-[16px] font-bold leading-[1.35] tracking-[-.015em] text-[#2d2e29]">{project.title}</h3>
                <p className="mt-1.5 line-clamp-2 min-h-[39px] text-[11px] leading-[1.55] text-[#575852]">{project.description}</p>
                <div className="mt-3 flex min-w-0 items-center gap-2.5 border-t border-[#efede8] pt-3">
                  {project.authorPhotoURL ? <img src={project.authorPhotoURL} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" /> : <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ede7dc] text-xs font-semibold text-[#76562f]">{project.authorName.slice(0, 1)}</span>}
                  <div className="min-w-0"><p className="truncate text-[11px] font-bold text-[#343530]">{project.authorName}</p><p className="truncate text-[9px] text-[#74756f]">{project.department || 'UniVerse-City student'}</p></div>
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-[#efede8] pt-2.5 text-[#4a4a44]">
                  <button onClick={() => void endorse(project)} aria-label={`${endorsed.includes(project.id) ? 'Remove endorsement' : 'Endorse'} ${project.title}`} aria-pressed={endorsed.includes(project.id)} className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold ${endorsed.includes(project.id) ? 'bg-[#f3e6d8] text-[#8d3f25]' : 'bg-[#f5f1e9] text-[#55331f] hover:bg-[#eee6d8]'}`}><HeartIcon filled={endorsed.includes(project.id)} /><span>{project.endorsementCount || 0}</span></button>
                  <button onClick={() => void openComments(project)} aria-label={`View ${project.commentCount || 0} comments on ${project.title}`} className="flex h-8 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium hover:bg-[#f5f3ef]"><CommentIcon /><span>{project.commentCount || 0}</span></button>
                  <button onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}/projects`); setMessage('Projects link copied.'); }} className="ml-auto flex h-8 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium hover:bg-[#f5f3ef]"><ShareIcon /><span>Share</span></button>
                </div>
              </div>
            </article>)}
          </div>

          <div className="mt-7 flex items-center justify-center gap-2" aria-label="Project pages">
            <button aria-label="Previous page" disabled={page === 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="h-9 w-9 rounded-lg border border-[#e5e2dd] bg-white text-[#575852] disabled:opacity-40">‹</button>
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => <button key={number} onClick={() => { setPage(number); document.getElementById('projects-top')?.scrollIntoView(); }} aria-current={page === number ? 'page' : undefined} className={`h-9 min-w-9 rounded-lg px-3 text-xs font-semibold ${page === number ? 'bg-[#542a17] text-white' : 'border border-[#e5e2dd] bg-white text-[#575852]'}`}>{number}</button>)}
            <button aria-label="Next page" disabled={page === totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="h-9 w-9 rounded-lg border border-[#e5e2dd] bg-white text-[#575852] disabled:opacity-40">›</button>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-4 rounded-xl bg-[#f0ede6] px-5 py-6 sm:flex-row sm:px-7">
            <div><p className="text-[9px] font-bold uppercase tracking-[.17em] text-[#987343]">Have an idea to share?</p><h2 className="mt-1 text-base font-bold text-[#343530]">Show us what you’re working on.</h2><p className="mt-1 text-[11px] text-[#77766f]">Submissions appear after the admin team approves them.</p></div>
            <button onClick={() => setModal(true)} className="shrink-0 rounded-lg bg-[#542a17] px-5 py-3 text-[11px] font-semibold text-white hover:bg-[#442214]">Post a Project</button>
          </div>
        </section>
      </div>
    </main>

    {commentsFor && <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"><section role="dialog" aria-modal="true" aria-labelledby="project-comments-title" className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl bg-[#fbfaf7] p-5 sm:rounded-2xl sm:p-6"><div className="flex items-start justify-between"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#987343]">Project discussion</p><h2 id="project-comments-title" className="mt-1 font-semibold text-[#2d2e29]">{commentsFor.title}</h2></div><button onClick={() => setCommentsFor(null)} aria-label="Close comments" className="rounded-full border border-[#ded9cf] px-3 py-1 text-lg">×</button></div><div className="mt-4 min-h-24 flex-1 space-y-3 overflow-y-auto">{comments.length ? comments.map((comment) => <div key={comment.id} className="rounded-lg bg-white p-3"><p className="text-xs font-semibold">{comment.authorName}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#64655e]">{comment.text}</p></div>) : <p className="py-8 text-center text-sm text-[#85847c]">Start the conversation about this project.</p>}</div>{error && <p role="alert" className="mt-2 text-xs text-[#a14e43]">{error}</p>}<form onSubmit={(event) => { event.preventDefault(); void postComment(); }} className="mt-4 flex gap-2 border-t border-[#e7e2d9] pt-4"><input value={commentDraft} onChange={(event) => setCommentDraft(event.target.value)} maxLength={500} placeholder={user ? 'Add a comment…' : 'Sign in with Google to join the conversation'} className="form-field"/><button disabled={busy || !commentDraft.trim()} className="shrink-0 rounded-lg bg-[#542a17] px-4 text-xs font-semibold text-white disabled:opacity-40">Post</button></form>{!user && <button onClick={() => void signInReader().then(setUser).catch(() => setError('Google sign-in could not be completed.'))} className="mt-3 text-xs font-semibold text-[#76562f]">Sign in with Google</button>}</section></div>}

    {modal && <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false); }}><section role="dialog" aria-modal="true" aria-labelledby="project-form-title" className="max-h-[94vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-[#fbfaf7] p-5 shadow-2xl sm:rounded-2xl sm:p-7"><div className="flex items-start justify-between"><div><p className="text-[9px] font-bold uppercase tracking-[.16em] text-[#987343]">Student submissions</p><h2 id="project-form-title" className="mt-1 font-serif text-3xl">Post a project</h2><p className="mt-1 text-xs text-[#77766f]">Sign in with Google; your Google name and photo appear on your project.</p></div><button onClick={() => setModal(false)} aria-label="Close" className="rounded-full border border-[#ded9cf] px-3 py-1.5 text-lg">×</button></div>
      {!user && <button onClick={() => void signInReader().then(setUser).catch(() => setError('Google sign-in could not be completed.'))} className="mt-5 w-full rounded-lg border border-[#d8d4c8] bg-white px-4 py-3 text-xs font-semibold">Continue with Google</button>}
      <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-4"><label className="block text-xs font-semibold text-[#505149]">Project title<input required maxLength={100} minLength={4} value={title} onChange={(event) => setTitle(event.target.value)} className="form-field mt-1.5"/></label><label className="block text-xs font-semibold text-[#505149]">Project summary<textarea required minLength={30} maxLength={1200} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} className="form-field mt-1.5 resize-y" placeholder="What are you building, exploring or researching?"/></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-semibold text-[#505149]">Category<select value={category} onChange={(event) => setCategory(event.target.value as ProjectCategory)} className="form-field mt-1.5">{PROJECT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label><label className="block text-xs font-semibold text-[#505149]">Department<input required maxLength={100} value={department} onChange={(event) => setDepartment(event.target.value)} className="form-field mt-1.5"/></label></div>
        <label className="block text-xs font-semibold text-[#505149]">Card cover image <span className="font-normal text-[#88867e]">(JPG, PNG or WebP · up to 20 MB)</span><input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCover(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded border border-[#d8d4c8] bg-white p-2 text-xs"/>{coverPreview && <img src={coverPreview} alt="Cover preview" className="mt-3 aspect-[1.68] w-full rounded-lg object-cover"/>}</label>
        <label className="block text-xs font-semibold text-[#505149]">Project PDF <span className="font-normal text-[#88867e]">(up to 20 MB)</span><input required type="file" accept="application/pdf,.pdf" onChange={(event) => setPdf(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded border border-[#d8d4c8] bg-white p-2 text-xs"/></label>
        {error && <p role="alert" className="text-xs text-[#a14e43]">{error}</p>}<div className="flex justify-end gap-3 border-t border-[#e7e2d9] pt-4"><button type="button" onClick={() => setModal(false)} className="rounded-lg border border-[#d8d4c8] px-4 py-2.5 text-xs">Cancel</button><button disabled={busy || !user} className="rounded-lg bg-[#542a17] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50">{busy ? 'Submitting…' : 'Submit for review'}</button></div></form>
    </section></div>}
  </>;
}
