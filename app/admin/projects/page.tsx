'use client';

import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { addDoc, collection, getDocs, limit, query, serverTimestamp } from 'firebase/firestore/lite';
import { auth } from '@/lib/firebaseAuth';
import { db } from '@/lib/firebase';
import { deleteProject, getProjectCategories, reviewProject, saveProjectCategories, updateProjectContent, type Project } from '@/lib/projects';
import { ProjectCover } from '@/lib/ProjectCover';

const statusOrder: Record<Project['status'], number> = { pending: 0, approved: 1, rejected: 2 };

export default function AdminProjectsPage() {
  const [rows, setRows] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [rejecting, setRejecting] = useState<Project | null>(null);
  const [reason, setReason] = useState('');
  const [editingId, setEditingId] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState('');
  const [editingCategory, setEditingCategory] = useState('');
  const [categoryDraft, setCategoryDraft] = useState('');
  const [savingCategories, setSavingCategories] = useState(false);
  const [categorySaved, setCategorySaved] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await getDocs(query(collection(db, 'projects'), limit(100)));
      const projects = result.docs.map((item) => ({ id: item.id, ...item.data() }) as Project);
      projects.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]
        || (b.createdAt?.toDate?.().getTime() || 0) - (a.createdAt?.toDate?.().getTime() || 0));
      setRows(projects);
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : 'Could not load project submissions.';
      setError(/permission|insufficient/i.test(message)
        ? 'Firestore denied access to project submissions. Confirm this Google account is in admins and publish the current Firestore rules.'
        : message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    getProjectCategories().then(setCategories).catch(() => setError('Could not load project categories.'));
  }, []);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    if (user) void load();
    else {
      setLoading(false);
      setError('Sign in with an administrator account to manage projects.');
    }
  }), [load]);

  function addCategory() {
    const value = newCategory.trim();
    if (!value) return;
    if (value.length > 40) { setError('Category names must be 40 characters or fewer.'); return; }
    if (categories.some((item) => item.toLowerCase() === value.toLowerCase())) { setError('That project category already exists.'); return; }
    setCategories((current) => [...current, value]);
    setNewCategory(''); setCategorySaved(false); setError('');
  }

  function saveCategoryEdit() {
    const value = categoryDraft.trim();
    if (!editingCategory || !value) return;
    if (value.length > 40) { setError('Category names must be 40 characters or fewer.'); return; }
    if (categories.some((item) => item !== editingCategory && item.toLowerCase() === value.toLowerCase())) { setError('That project category already exists.'); return; }
    setCategories((current) => current.map((item) => item === editingCategory ? value : item));
    setEditingCategory(''); setCategoryDraft(''); setCategorySaved(false); setError('');
  }

  function removeCategory(value: string) {
    if (categories.length <= 1) { setError('Keep at least one project category.'); return; }
    setCategories((current) => current.filter((item) => item !== value));
    setCategorySaved(false);
  }

  async function persistCategories() {
    setSavingCategories(true); setCategorySaved(false); setError('');
    try { await saveProjectCategories(categories); setCategorySaved(true); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not save project categories.'); }
    finally { setSavingCategories(false); }
  }

  function beginEdit(project: Project) {
    setEditingId(project.id);
    setEditTitle(project.title);
    setEditDescription(project.description);
    setEditCategory(project.category);
    setError('');
  }

  async function saveContent(project: Project) {
    const title = editTitle.trim();
    const description = editDescription.trim();
    if (title.length < 4 || title.length > 100) {
      setError('Project titles must be between 4 and 100 characters.');
      return;
    }
    if (description.length < 30 || description.length > 1200) {
      setError('Project descriptions must be between 30 and 1,200 characters.');
      return;
    }
    if (title === project.title && description === project.description && editCategory === project.category) {
      setEditingId('');
      return;
    }
    setBusy(project.id);
    setError('');
    try {
      await updateProjectContent(project.id, title, description, editCategory);
      setRows((current) => current.map((item) => item.id === project.id ? { ...item, title, description, category: editCategory } : item));
      setEditingId('');
      try {
        await addDoc(collection(db, 'moderationLogs'), {
          actorEmail: auth.currentUser?.email || '',
          action: 'project_edited',
          targetUid: project.authorUid,
          reason: `Updated the title, description and category (${editCategory}) for “${title}”.`,
          createdAt: serverTimestamp(),
        });
      } catch (logError) {
        console.error('Project details were saved, but the moderation log could not be written.', logError);
        setError('Project details were saved, but the admin activity log could not be updated.');
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save project details.');
    } finally {
      setBusy('');
    }
  }

  async function decision(project: Project, status: 'approved' | 'rejected', note = '') {
    setBusy(project.id);
    setError('');
    try {
      await reviewProject(project, status, note, auth.currentUser?.email || '');
      setRows((current) => current.map((item) => item.id === project.id
        ? { ...item, status, rejectionReason: status === 'rejected' ? note.trim() : '' }
        : item));
      setRejecting(null);
      setReason('');
      try {
        await addDoc(collection(db, 'moderationLogs'), {
          actorEmail: auth.currentUser?.email || '',
          action: `project_${status}`,
          targetUid: project.authorUid,
          reason: status === 'rejected' ? note : `Project ${project.title}`,
          createdAt: serverTimestamp(),
        });
      } catch (logError) {
        console.error('Project decision was saved, but the moderation log could not be written.', logError);
        setError('The project decision was saved, but the admin activity log could not be updated.');
      }
    } catch (reviewError) {
      setError(reviewError instanceof Error ? reviewError.message : 'Could not save this review.');
    } finally {
      setBusy('');
    }
  }

  async function downloadPdf(project: Project) {
    if (!project.pdfKey || !auth.currentUser) return;
    setBusy(`pdf-${project.id}`);
    setError('');
    try {
      const response = await fetch(`/api/projects/upload?key=${encodeURIComponent(project.pdfKey)}`, {
        headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
      });
      if (!response.ok) throw new Error(await response.text() || 'Could not retrieve the private PDF.');
      const { url } = await response.json() as { url: string };
      window.location.assign(url);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Could not retrieve the private PDF.');
    } finally {
      setBusy('');
    }
  }

  async function remove(project: Project) {
    if (!window.confirm(`Permanently delete “${project.title}”?`)) return;
    setBusy(project.id);
    setError('');
    try {
      if (auth.currentUser) {
        for (const key of [project.pdfKey, project.coverKey].filter((value): value is string => Boolean(value))) {
          const response = await fetch(`/api/projects/upload?key=${encodeURIComponent(key)}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
          });
          if (!response.ok) throw new Error(await response.text() || 'Could not remove the project files.');
        }
      }
      await deleteProject(project);
      setRows((current) => current.filter((item) => item.id !== project.id));
      await addDoc(collection(db, 'moderationLogs'), {
        actorEmail: auth.currentUser?.email || '',
        action: 'project_deleted',
        targetUid: project.authorUid,
        reason: `Project ${project.title} permanently deleted`,
        createdAt: serverTimestamp(),
      });
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this project.');
    } finally {
      setBusy('');
    }
  }

  return <div>
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#e5dfd4] pb-6">
      <div>
        <p className="text-[9px] font-bold uppercase tracking-[.2em] text-[#a17b47]">Student submissions · Review</p>
        <h1 className="mt-2 font-serif text-4xl tracking-[-.04em] text-[#292e28]">Projects</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-[#77766f]">Review submissions, correct title or description errors, and manage approved work. Rejected students see the reason when they return to Projects.</p>
      </div>
      <button onClick={() => void load()} className="rounded-full border border-[#ded9cf] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#575950] hover:bg-white">Refresh</button>
    </div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#e6cbc6] bg-[#fbf1ef] px-4 py-3 text-sm text-[#934c43]">{error}</p>}
    <section className="mt-7 rounded-2xl border border-[#e7e2d8] bg-[#fbfaf7] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="font-serif text-2xl text-[#292e28]">Project categories</h2><p className="mt-1 text-xs leading-5 text-[#77766f]">Manage the categories students can choose when submitting projects.</p></div>
        <button type="button" onClick={() => void persistCategories()} disabled={savingCategories || categories.length === 0} className="rounded-lg bg-[#76501f] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{savingCategories ? 'Saving…' : 'Save categories'}</button>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {categories.map((item) => <div key={item} className="flex min-w-0 items-center gap-2 rounded-xl border border-[#e7e2d8] bg-white p-2.5">
          {editingCategory === item ? <><input autoFocus value={categoryDraft} onChange={(event) => setCategoryDraft(event.target.value)} maxLength={40} className="form-field min-w-0 flex-1 py-2" aria-label={`Rename ${item}`} /><button type="button" onClick={saveCategoryEdit} className="text-xs font-semibold text-[#76501f]">Save</button><button type="button" onClick={() => { setEditingCategory(''); setCategoryDraft(''); }} className="text-xs text-[#77766f]">Cancel</button></> : <><span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#41423d]">{item}</span><button type="button" onClick={() => { setEditingCategory(item); setCategoryDraft(item); }} className="text-xs text-[#76501f] underline">Edit</button><button type="button" onClick={() => removeCategory(item)} className="text-xs text-[#9b554a] underline">Delete</button></>}
        </div>)}
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row"><input value={newCategory} onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addCategory(); } }} maxLength={40} placeholder="Add a project category" className="form-field min-w-0 flex-1" /><button type="button" onClick={addCategory} className="rounded-lg border border-[#d9cdb8] px-4 py-2.5 text-xs font-semibold text-[#76562f] hover:bg-white">Add category</button></div>
      {categorySaved && <p role="status" className="mt-3 text-xs text-[#456447]">Project categories saved. They are now available in the student submission form.</p>}
    </section>
    {loading ? <p className="p-8 text-sm text-[#77766f]">Loading projects…</p> : rows.length === 0
      ? <div className="mt-7 rounded-2xl border border-[#e7e2d8] bg-[#fbfaf7] p-10 text-center"><p className="font-serif text-2xl">No projects to manage</p><p className="mt-2 text-sm text-[#77766f]">Student submissions will appear here.</p></div>
      : <div className="mt-7 space-y-4">{rows.map((project) => {
        const isEditing = editingId === project.id;
        const isBusy = busy === project.id;
        return <article key={project.id} className="rounded-2xl border border-[#e7e2d8] bg-[#fbfaf7] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <ProjectCover src={project.coverUrl} alt={`${project.title} cover`} className="mb-4 aspect-[1.68] w-full max-w-sm rounded-lg object-cover" />
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#f3eee4] px-3 py-1 text-[9px] font-bold uppercase tracking-wider text-[#7b6038]">{project.category}</span>
                <span className="text-[10px] text-[#929087]">{project.department}</span>
              </div>
              {isEditing ? <div className="mt-4 space-y-4">
                <label className="block text-xs font-semibold text-[#505149]">Project title
                  <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} minLength={4} maxLength={100} className="form-field mt-1.5" />
                  <span className="mt-1 block text-[10px] font-normal text-[#77766f]">{editTitle.length}/100 characters</span>
                </label>
                <label className="block text-xs font-semibold text-[#505149]">Project category
                  <select value={editCategory} onChange={(event) => setEditCategory(event.target.value)} className="form-field mt-1.5">
                    {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-[#505149]">Project description
                  <textarea value={editDescription} onChange={(event) => setEditDescription(event.target.value)} minLength={30} maxLength={1200} rows={5} className="form-field mt-1.5 resize-y text-sm leading-6" />
                  <span className="mt-1 block text-[10px] font-normal text-[#77766f]">{editDescription.length}/1,200 characters</span>
                </label>
              </div> : <>
                <h2 className="mt-3 font-serif text-2xl">{project.title}</h2>
                <p className="mt-1 text-xs text-[#77766f]">By {project.authorName} · UID {project.authorUid}</p>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-[#484c46]">{project.description}</p>
              </>}
              <button type="button" onClick={() => void downloadPdf(project)} disabled={busy === `pdf-${project.id}`} className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[#76562f] underline underline-offset-4 disabled:opacity-50">{busy === `pdf-${project.id}` ? 'Preparing PDF…' : 'Download attached PDF ↗'}</button>
            </div>
            <span className={`rounded-full px-3 py-1 text-[9px] font-bold uppercase tracking-wider ${project.status === 'approved' ? 'bg-[#edf5ed] text-[#456447]' : project.status === 'rejected' ? 'bg-[#f8efed] text-[#945347]' : 'bg-[#f7f1e5] text-[#8e6d3d]'}`}>{project.status}</span>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#e9e4da] pt-4">
            <button disabled={isBusy} onClick={() => void remove(project)} className="mr-auto rounded-lg px-4 py-2 text-xs font-semibold text-[#9b554a] hover:bg-[#f8efed] disabled:opacity-40">Delete</button>
            {isEditing ? <>
              <button disabled={isBusy} onClick={() => { setEditingId(''); setError(''); }} className="rounded-lg border border-[#ded9cf] px-4 py-2.5 text-xs font-semibold text-[#575950] disabled:opacity-40">Cancel</button>
              <button disabled={isBusy} onClick={() => void saveContent(project)} className="rounded-lg bg-[#76501f] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{isBusy ? 'Saving…' : 'Save changes'}</button>
            </> : <>
              <button disabled={Boolean(busy)} onClick={() => beginEdit(project)} className="rounded-lg border border-[#d9cdb8] px-4 py-2.5 text-xs font-semibold text-[#76562f] disabled:opacity-40">Edit title & description</button>
              {project.status === 'pending' && <>
                <button disabled={Boolean(busy)} onClick={() => void decision(project, 'approved')} className="rounded-lg bg-[#456447] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40">Approve</button>
                <button disabled={Boolean(busy)} onClick={() => { setRejecting(project); setReason(''); }} className="rounded-lg border border-[#d9c5bd] px-4 py-2.5 text-xs font-semibold text-[#945347] disabled:opacity-40">Reject</button>
              </>}
            </>}
          </div>
        </article>;
      })}</div>}
    {rejecting && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"><section role="dialog" aria-modal="true" aria-labelledby="reject-title" className="w-full max-w-md rounded-2xl bg-[#fbfaf7] p-6 shadow-2xl"><h2 id="reject-title" className="font-serif text-2xl">Reject submission</h2><p className="mt-2 text-sm text-[#77766f]">Give {rejecting.authorName} a useful note. They will see it when they revisit Projects.</p><textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} rows={4} className="form-field mt-4" placeholder="What should the student know?"/><div className="mt-5 flex justify-end gap-2"><button onClick={() => setRejecting(null)} className="rounded-lg border border-[#ded9cf] px-4 py-2 text-xs">Cancel</button><button disabled={reason.trim().length < 3 || busy === rejecting.id} onClick={() => void decision(rejecting, 'rejected', reason)} className="rounded-lg bg-[#965448] px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">Confirm rejection</button></div></section></div>}
  </div>;
}

