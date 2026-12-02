import {
  addDoc, collection, deleteDoc, doc, getDocs, limit, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore/lite';
import { app, db } from '@/lib/firebase';

export const PROJECT_CATEGORIES = ['Electronics', 'Software', 'Energy', 'Other'] as const;
export const PROJECT_PDF_MAX_BYTES = 20 * 1024 * 1024;
export type ProjectCategory = typeof PROJECT_CATEGORIES[number];
export type Project = {
  id: string; title: string; description: string; category: ProjectCategory;
  authorUid: string; authorName: string; authorPhotoURL: string | null;
  department: string; coverUrl: string; coverKey?: string; pdfKey?: string; status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string; likeCount?: number; endorsementCount?: number; commentCount?: number; createdAt?: { toDate?: () => Date };
};

const projects = collection(db, 'projects');
function newestFirst(rows: Project[]) {
  return rows.sort((a, b) => (b.createdAt?.toDate?.().getTime() || 0) - (a.createdAt?.toDate?.().getTime() || 0));
}
export async function getApprovedProjects() {
  const result = await getDocs(query(projects, where('status', '==', 'approved'), limit(60)));
  return newestFirst(result.docs.map((item) => ({ id: item.id, ...item.data() }) as Project));
}
export async function getMyProjectSubmissions(uid: string) {
  const result = await getDocs(query(projects, where('authorUid', '==', uid), limit(30)));
  return newestFirst(result.docs.map((item) => ({ id: item.id, ...item.data() }) as Project));
}
export async function subscribeApprovedProjects(onRows: (rows: Project[]) => void, onError: (error: unknown) => void) {
  const firestore = await import('firebase/firestore');
  const realtimeDb = firestore.getFirestore(app);
  const approvedQuery = firestore.query(
    firestore.collection(realtimeDb, 'projects'),
    firestore.where('status', '==', 'approved'),
    firestore.limit(60),
  );
  return firestore.onSnapshot(approvedQuery, (snapshot) => {
    onRows(newestFirst(snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as Project)));
  }, onError);
}
export async function subscribeProjectReaction(
  projectId: string,
  uid: string,
  reaction: 'like' | 'endorse',
  onActive: (active: boolean) => void,
) {
  const firestore = await import('firebase/firestore');
  const realtimeDb = firestore.getFirestore(app);
  const collectionName = reaction === 'like' ? 'likes' : 'endorsements';
  return firestore.onSnapshot(firestore.doc(realtimeDb, 'projects', projectId, collectionName, uid), (snapshot) => {
    onActive(snapshot.exists());
  });
}
export async function createProject(data: Omit<Project, 'id' | 'status'>) {
  const ref = doc(projects);
  await setDoc(ref, { ...data, coverUrl: `/api/projects/cover?projectId=${ref.id}`, status: 'pending', likeCount: 0, endorsementCount: 0, commentCount: 0, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  return ref;
}
export async function reviewProject(project: Project, action: 'approved' | 'rejected', reason: string, adminEmail: string) {
  await updateDoc(doc(db, 'projects', project.id), {
    status: action, rejectionReason: action === 'rejected' ? reason.trim() : '',
    reviewedBy: adminEmail, reviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
}
export async function updateProjectContent(projectId: string, title: string, description: string) {
  await updateDoc(doc(db, 'projects', projectId), {
    title: title.trim(),
    description: description.trim(),
    updatedAt: serverTimestamp(),
  });
}
export async function deleteProject(project: Project) { await deleteDoc(doc(db, 'projects', project.id)); }
export async function toggleProjectReaction(projectId: string, uid: string, reaction: 'like' | 'endorse') {
  const field = reaction === 'like' ? 'likeCount' : 'endorsementCount';
  const collectionName = reaction === 'like' ? 'likes' : 'endorsements';
  const firestore = await import('firebase/firestore');
  const realtimeDb = firestore.getFirestore(app);
  const projectRef = firestore.doc(realtimeDb, 'projects', projectId);
  const reactionRef = firestore.doc(realtimeDb, 'projects', projectId, collectionName, uid);
  return firestore.runTransaction(realtimeDb, async (transaction) => {
    const [projectSnapshot, reactionSnapshot] = await Promise.all([
      transaction.get(projectRef), transaction.get(reactionRef),
    ]);
    if (!projectSnapshot.exists() || projectSnapshot.data().status !== 'approved') {
      throw new Error('Only approved projects can be liked or endorsed.');
    }
    const currentCount = Number(projectSnapshot.data()[field]) || 0;
    if (reactionSnapshot.exists()) {
      transaction.delete(reactionRef);
      transaction.update(projectRef, { [field]: Math.max(0, currentCount - 1) });
      return false;
    }
    // Use the sentinel from the same full Firestore SDK as this transaction.
    // The lite SDK sentinel is not accepted by the full SDK and causes
    // invalid-argument when saving likes or endorsements.
    transaction.set(reactionRef, { uid, createdAt: firestore.serverTimestamp() });
    transaction.update(projectRef, { [field]: currentCount + 1 });
    return true;
  });
}
export type ProjectComment = { id: string; uid: string; authorName: string; text: string; createdAt?: { toDate?: () => Date } };
export async function getProjectComments(projectId: string) {
  const result = await getDocs(query(collection(db, 'projects', projectId, 'comments'), orderBy('createdAt', 'asc'), limit(40)));
  return result.docs.map((item) => ({ id: item.id, ...item.data() }) as ProjectComment);
}
export async function addProjectComment(projectId: string, uid: string, authorName: string, text: string, authorPhotoURL: string | null) {
  return addDoc(collection(db, 'projects', projectId, 'comments'), { uid, authorName, authorPhotoURL, text: text.trim(), createdAt: serverTimestamp() });
}

