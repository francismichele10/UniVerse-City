import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  collection, doc, getDoc, serverTimestamp, setDoc, updateDoc, deleteDoc, writeBatch,
} from 'firebase/firestore';

const projectId = 'demo-universe-city';
let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

after(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'admins/admin@example.com'), { email: 'admin@example.com' });
  });
});

function signedIn(uid = 'student-uid-001', email = 'student@example.com') {
  return testEnv.authenticatedContext(uid, { email, name: 'Test Student' }).firestore();
}

async function createProfile(db, uid = 'student-uid-001', username = 'student_001') {
  const batch = writeBatch(db);
  batch.set(doc(db, 'communityUsernames', username), {
    uid, username, createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'communityProfiles', uid), {
    uid, displayName: 'Test Student', username, photoURL: null,
    verified: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await batch.commit();
}

async function createPost(db, uid = 'student-uid-001') {
  const ref = doc(collection(db, 'communityPosts'));
  await setDoc(ref, {
    text: 'A test community post',
    authorUid: uid,
    authorName: 'Test Student',
    authorPhotoURL: null,
    status: 'published',
    createdAt: serverTimestamp(),
  });
  return ref;
}

async function createComment(db, uid = 'student-uid-001', postId = 'post-001') {
  const ref = doc(collection(db, 'comments'));
  await setDoc(ref, {
    postId, postSlug: 'test-post', postTitle: 'Test Post',
    authorUid: uid, authorName: 'Test Student', authorPhotoURL: null,
    text: 'A test comment', parentId: null, createdAt: serverTimestamp(),
  });
  return ref;
}

async function createProject(db, uid = 'student-uid-001', category = 'Software') {
  const ref = doc(collection(db, 'projects'));
  await setDoc(ref, {
    title: 'Accessible campus study planner',
    description: 'A student-built tool to help classmates plan quieter, more accessible study sessions across campus.',
    category, authorUid: uid, authorName: 'Test Student', authorPhotoURL: null,
    department: 'Computer Science', coverUrl: `/api/projects/cover?projectId=${ref.id}`,
    coverKey: `covers/${uid}/12345678-abcd-1234-abcd-123456789abc.jpg`,
    pdfKey: `submissions/${uid}/12345678-abcd-1234-abcd-123456789abc.pdf`,
    status: 'pending', likeCount: 0, endorsementCount: 0, commentCount: 0,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return ref;
}

describe('Community Firestore security rules', () => {
  it('blocks unauthenticated profile, post and comment creation', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(createProfile(db));
    await assertFails(createPost(db));
    await assertFails(createComment(db));
  });

  it('allows a student to create a unique profile and matching username reservation', async () => {
    const db = signedIn();
    await assertSucceeds(createProfile(db));
  });

  it('prevents students from self-verifying or changing their registered identity', async () => {
    const db = signedIn();
    await createProfile(db);
    await assertFails(updateDoc(doc(db, 'communityProfiles/student-uid-001'), {
      verified: true, updatedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(db, 'communityProfiles/student-uid-001'), {
      displayName: 'Changed Name', updatedAt: serverTimestamp(),
    }));
  });

  it('allows a profiled student to publish a text post and comment', async () => {
    const db = signedIn();
    await createProfile(db);
    const post = await createPost(db);
    await assertSucceeds(createComment(db, 'student-uid-001', post.id));
  });

  it('enforces a full suspension for both posting and commenting', async () => {
    const db = signedIn();
    await createProfile(db);
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'accountRestrictions/student-uid-001'), {
        active: true, mode: 'full', expiresAt: null,
      });
    });
    await assertFails(createPost(db));
    await assertFails(createComment(db));
  });

  it('enforces a posting-only restriction while allowing comments', async () => {
    const db = signedIn();
    await createProfile(db);
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'accountRestrictions/student-uid-001'), {
        active: true, mode: 'post', expiresAt: null,
      });
    });
    await assertFails(createPost(db));
    await assertSucceeds(createComment(db));
  });

  it('enforces a commenting-only restriction while allowing posts', async () => {
    const db = signedIn();
    await createProfile(db);
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'accountRestrictions/student-uid-001'), {
        active: true, mode: 'comment', expiresAt: null,
      });
    });
    await assertSucceeds(createPost(db));
    await assertFails(createComment(db));
  });

  it('allows post owners to edit only their own post text and records an edited timestamp', async () => {
    const owner = signedIn();
    await createProfile(owner);
    const post = await createPost(owner);
    await assertSucceeds(updateDoc(doc(owner, 'communityPosts', post.id), {
      text: 'Updated post text', editedAt: serverTimestamp(),
    }));
    const other = signedIn('another-student-uid', 'other@example.com');
    await assertFails(updateDoc(doc(other, 'communityPosts', post.id), {
      text: 'Changed by someone else', editedAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(doc(owner, 'communityPosts', post.id), {
      status: 'hidden', editedAt: serverTimestamp(),
    }));
  });

  it('allows owners to delete their posts but prevents another student from doing so', async () => {
    const owner = signedIn();
    await createProfile(owner);
    const post = await createPost(owner);
    const other = signedIn('another-student-uid', 'other@example.com');
    await assertFails(deleteDoc(doc(other, 'communityPosts', post.id)));
    await assertSucceeds(deleteDoc(doc(owner, 'communityPosts', post.id)));
  });

  it('allows an authenticated student to like and unlike a community post only as themselves', async () => {
    const owner = signedIn();
    await createProfile(owner);
    const post = await createPost(owner);
    const student = signedIn('liker-uid', 'liker@example.com');
    const likeRef = doc(student, 'communityPosts', post.id, 'likes', 'liker-uid');

    await assertSucceeds(setDoc(likeRef, { uid: 'liker-uid', createdAt: serverTimestamp() }));
    await assertSucceeds(getDoc(likeRef));
    await assertSucceeds(deleteDoc(likeRef));

    const forgedLike = doc(student, 'communityPosts', post.id, 'likes', 'another-uid');
    await assertFails(setDoc(forgedLike, { uid: 'another-uid', createdAt: serverTimestamp() }));
  });

  it('allows only admins to change post moderation status and write audit logs', async () => {
    const owner = signedIn();
    await createProfile(owner);
    const post = await createPost(owner);
    await assertFails(updateDoc(doc(owner, 'communityPosts', post.id), { status: 'hidden' }));
    const admin = signedIn('admin-uid', 'admin@example.com');
    await assertSucceeds(updateDoc(doc(admin, 'communityPosts', post.id), { status: 'hidden' }));
    const logRef = doc(admin, 'moderationLogs', 'test-log');
    await assertSucceeds(setDoc(logRef, {
      actorEmail: 'admin@example.com', action: 'community_post_hidden',
      targetUid: 'student-uid-001', reason: 'Test moderation action', createdAt: serverTimestamp(),
    }));
    await assertSucceeds(setDoc(doc(admin, 'moderationLogs', 'restriction-log'), {
      actorEmail: 'admin@example.com', action: 'restriction_applied',
      targetUid: 'student-uid-001', reason: 'Repeated guideline violations',
      mode: 'full', expiresAt: null, createdAt: serverTimestamp(),
    }));
    await assertFails(setDoc(doc(owner, 'moderationLogs', 'student-log'), {
      actorEmail: 'student@example.com', action: 'forged_action',
      targetUid: 'student-uid-001', createdAt: serverTimestamp(),
    }));
    await assertFails(updateDoc(logRef, { reason: 'Tampered log' }));
    await assertFails(deleteDoc(logRef));
  });
});

describe('Project Firestore security rules', () => {
  it('allows admins to manage project categories and restricts submissions to the active categories', async () => {
    const admin = signedIn('admin-uid', 'admin@example.com');
    await assertSucceeds(setDoc(doc(admin, 'settings', 'projectCategories'), {
      categories: ['Software', 'Energy', 'Robotics'], updatedAt: serverTimestamp(),
    }));
    const student = signedIn();
    const accepted = await createProject(student, 'student-uid-001', 'Robotics');
    await assertSucceeds(getDoc(accepted));
    await assertFails(createProject(student, 'student-uid-001', 'Other'));
    await assertFails(setDoc(doc(student, 'settings', 'projectCategories'), {
      categories: ['Student-controlled'], updatedAt: serverTimestamp(),
    }));
  });

  it('allows a Google-authenticated student to submit a pending project and read their own submission', async () => {
    const db = signedIn();
    const project = await createProject(db);
    await assertSucceeds(getDoc(project));
  });

  it('keeps pending projects private from other students and unauthenticated visitors', async () => {
    const owner = signedIn();
    const project = await createProject(owner);
    await assertFails(getDoc(doc(signedIn('other-student'), 'projects', project.id)));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'projects', project.id)));
  });

  it('does not allow students to approve their own projects, while admins can approve', async () => {
    const owner = signedIn();
    const project = await createProject(owner);
    await assertFails(updateDoc(project, { status: 'approved', reviewedAt: serverTimestamp(), updatedAt: serverTimestamp() }));
    const admin = signedIn('admin-uid', 'admin@example.com');
    await assertSucceeds(updateDoc(doc(admin, 'projects', project.id), {
      status: 'approved', rejectionReason: '', reviewedBy: 'admin@example.com', reviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
  });

  it('allows approved-project likes only when the matching counter changes atomically', async () => {
    const owner = signedIn();
    const project = await createProject(owner);
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'projects', project.id), { status: 'approved' });
    });
    const student = signedIn('liker-uid', 'liker@example.com');
    const projectRef = doc(student, 'projects', project.id);
    const likeRef = doc(student, 'projects', project.id, 'likes', 'liker-uid');
    await assertFails(setDoc(likeRef, { uid: 'liker-uid', createdAt: serverTimestamp() }));
    await assertFails(updateDoc(projectRef, { likeCount: 1 }));

    const likeBatch = writeBatch(student);
    likeBatch.set(likeRef, { uid: 'liker-uid', createdAt: serverTimestamp() });
    likeBatch.update(projectRef, { likeCount: 1 });
    await assertSucceeds(likeBatch.commit());
    assert.equal((await getDoc(projectRef)).data().likeCount, 1);
    await assertSucceeds(getDoc(likeRef));
    await assertFails(getDoc(doc(signedIn('another-uid'), 'projects', project.id, 'likes', 'liker-uid')));

    const unlikeBatch = writeBatch(student);
    unlikeBatch.delete(likeRef);
    unlikeBatch.update(projectRef, { likeCount: 0 });
    await assertSucceeds(unlikeBatch.commit());
    assert.equal((await getDoc(projectRef)).data().likeCount, 0);
    await assertFails(updateDoc(projectRef, { likeCount: 1 }));
  });

  it('requires admins to give a reason when rejecting a project', async () => {
    const owner = signedIn();
    const project = await createProject(owner);
    const admin = signedIn('admin-uid', 'admin@example.com');
    await assertFails(updateDoc(doc(admin, 'projects', project.id), {
      status: 'rejected', rejectionReason: '', reviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(admin, 'projects', project.id), {
      status: 'rejected', rejectionReason: 'Please add a clearer project summary.',
      reviewedBy: 'admin@example.com', reviewedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    }));
    await assertSucceeds(getDoc(doc(owner, 'projects', project.id)));
  });

  it('allows endorsements and comments only after admin approval', async () => {
    const owner = signedIn();
    const project = await createProject(owner);
    const student = signedIn('another-student', 'another@example.com');
    const endorsement = doc(student, 'projects', project.id, 'endorsements', 'another-student');
    await assertFails(setDoc(endorsement, { uid: 'another-student', createdAt: serverTimestamp() }));
    const comment = doc(collection(student, 'projects', project.id, 'comments'));
    await assertFails(setDoc(comment, { uid: 'another-student', authorName: 'Test Student', authorPhotoURL: null, text: 'Nice idea', createdAt: serverTimestamp() }));
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await updateDoc(doc(context.firestore(), 'projects', project.id), { status: 'approved' });
    });
    const endorsementBatch = writeBatch(student);
    endorsementBatch.set(endorsement, { uid: 'another-student', createdAt: serverTimestamp() });
    endorsementBatch.update(doc(student, 'projects', project.id), { endorsementCount: 1 });
    await assertSucceeds(endorsementBatch.commit());
    await assertSucceeds(setDoc(comment, { uid: 'another-student', authorName: 'Test Student', authorPhotoURL: null, text: 'Nice idea', createdAt: serverTimestamp() }));
  });
});
