import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore/lite';
import { db } from '@/lib/firebase';

export const COMMUNITY_POST_LIMIT = 15;
export const COMMUNITY_POST_MAX_LENGTH = 280;

export interface CommunityPost {
  id: string;
  text: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL: string | null;
  createdAt: unknown;
  editedAt?: unknown;
  status: 'published' | 'hidden';
  imageUrl?: string | null;
  imageKey?: string | null;
  quotePost?: { id: string; text: string; authorUid: string; authorName: string; authorPhotoURL: string | null } | null;
}

const postsRef = collection(db, 'communityPosts');

function mapPost(snapshot: QueryDocumentSnapshot<DocumentData>): CommunityPost {
  return { id: snapshot.id, ...snapshot.data() } as CommunityPost;
}

export async function getCommunityPosts(cursor?: QueryDocumentSnapshot<DocumentData> | null) {
  const constraints = [
    where('status', '==', 'published'),
    orderBy('createdAt', 'desc'),
    ...(cursor ? [startAfter(cursor)] : []),
    limit(COMMUNITY_POST_LIMIT),
  ];

  const snapshot = await getDocs(query(postsRef, ...constraints));

  return {
    posts: snapshot.docs.map(mapPost),
    cursor: snapshot.docs.length ? snapshot.docs[snapshot.docs.length - 1] : null,
    hasMore: snapshot.docs.length === COMMUNITY_POST_LIMIT,
  };
}

export async function publishCommunityPost(data: {
  text: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL: string | null;
  imageUrl?: string | null;
  imageKey?: string | null;
  quotePost?: { id: string; text: string; authorUid: string; authorName: string; authorPhotoURL: string | null } | null;
}) {
  const text = data.text.trim();

  if (!text || text.length > COMMUNITY_POST_MAX_LENGTH) {
    throw new Error('Your post must be between 1 and 280 characters.');
  }

  return addDoc(postsRef, {
    text,
    authorUid: data.authorUid,
    authorName: data.authorName,
    authorPhotoURL: data.authorPhotoURL,
    status: 'published',
    createdAt: serverTimestamp(),
    ...(data.imageUrl ? { imageUrl: data.imageUrl } : {}),
    ...(data.imageKey ? { imageKey: data.imageKey } : {}),
    ...(data.quotePost ? { quotePost: data.quotePost } : {}),
  });
}

/**
 * Cascade-delete a Community post's dependent Firestore documents.
 * Replies share the comments collection through parentId; comment likes are
 * nested under comments. Independent quote posts are intentionally preserved.
 */
export async function removeCommunityPost(postId: string) {
  const postRef = doc(db, 'communityPosts', postId);
  const postSnapshot = await getDoc(postRef);
  if (!postSnapshot.exists()) return;

  const [postLikes, comments, reports] = await Promise.all([
    getDocs(collection(db, 'communityPosts', postId, 'likes')),
    getDocs(collection(db, 'communityPosts', postId, 'comments')),
    getDocs(collection(db, 'communityPosts', postId, 'reports')),
  ]);
  const commentLikes = await Promise.all(comments.docs.map(comment =>
    getDocs(collection(db, 'communityPosts', postId, 'comments', comment.id, 'likes'))
  ));
  const dependentRefs = [
    ...postLikes.docs.map(item => item.ref),
    ...comments.docs.map(item => item.ref),
    ...reports.docs.map(item => item.ref),
    ...commentLikes.flatMap(snapshot => snapshot.docs.map(item => item.ref)),
  ];

  // Firestore permits at most 500 writes per batch; leave room below the limit.
  for (let offset = 0; offset < dependentRefs.length; offset += 450) {
    const batch = writeBatch(db);
    dependentRefs.slice(offset, offset + 450).forEach(reference => batch.delete(reference));
    await batch.commit();
  }

  // Parent is deleted last: a failed dependent cleanup won't masquerade as success.
  await deleteDoc(postRef);
}
