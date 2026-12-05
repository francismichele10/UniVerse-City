import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, Text, TextInput, View } from 'react-native';
import {
  addDoc, collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy,
  query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db } from '@/src/firebase';
import { useGoogleSignIn } from '@/src/useGoogleSignIn';

type CommunityPost = {
  id: string; text: string; authorUid: string; authorName?: string;
  authorPhotoURL?: string | null; createdAt?: { toDate?: () => Date };
};

const brown = '#76552F';

export default function CommunityScreen() {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [profiles, setProfiles] = useState<Record<string, { displayName: string; photoURL: string | null }>>({});
  const [liked, setLiked] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentFor, setCommentFor] = useState<string | null>(null);
  const [comments, setComments] = useState<Record<string, { id: string; text: string; authorName: string }[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const google = useGoogleSignIn();

  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    const feed = query(collection(db, 'communityPosts'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limit(30));
    return onSnapshot(feed, snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as CommunityPost));
      setPosts(rows);
      setLoading(false);
      setError('');
    }, err => {
      console.error('Community feed:', err);
      setError('The Community feed could not be loaded. Check the Firestore index and security rules.');
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!user) { setLiked([]); return; }
    const unsubscribers = posts.map(post => onSnapshot(doc(db, 'communityPosts', post.id, 'likes', user.uid), snap => {
      setLiked(current => snap.exists() ? [...new Set([...current, post.id])] : current.filter(id => id !== post.id));
    }));
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [posts, user]);

  useEffect(() => {
    const ids = [...new Set(posts.map(post => post.authorUid))];
    if (!ids.length) return;
    void Promise.all(ids.map(async uid => {
      const snap = await getDoc(doc(db, 'communityProfiles', uid));
      if (snap.exists()) setProfiles(current => ({ ...current, [uid]: snap.data() as { displayName: string; photoURL: string | null } }));
    }));
  }, [posts]);

  async function publish() {
    const value = text.trim();
    if (!user || !value || busy) return;
    setBusy(true); setError('');
    try {
      const profile = await getDoc(doc(db, 'communityProfiles', user.uid));
      if (!profile.exists()) throw new Error('Set up your Community username in the Profile tab before posting.');
      const data = profile.data();
      await addDoc(collection(db, 'communityPosts'), {
        text: value, authorUid: user.uid, authorName: data.displayName,
        authorPhotoURL: data.photoURL ?? null, status: 'published', createdAt: serverTimestamp(),
      });
      setText('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Your post could not be published.'); }
    finally { setBusy(false); }
  }

  async function toggleLike(post: CommunityPost) {
    if (!user) { await google.signIn(); return; }
    const ref = doc(db, 'communityPosts', post.id, 'likes', user.uid);
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) await deleteDoc(ref);
      else await setDoc(ref, { uid: user.uid, createdAt: serverTimestamp() });
    } catch { setError('Your like could not be saved. Please try again.'); }
  }

  async function sendComment(post: CommunityPost) {
    if (!user) { await google.signIn(); return; }
    const value = commentText.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      const profile = await getDoc(doc(db, 'communityProfiles', user.uid));
      if (!profile.exists()) throw new Error('Set up your Community profile before commenting.');
      const data = profile.data();
      await addDoc(collection(db, 'communityPosts', post.id, 'comments'), {
        text: value, authorUid: user.uid, authorName: data.displayName,
        authorPhotoURL: data.photoURL ?? null, parentId: null, createdAt: serverTimestamp(),
      });
      setCommentText('');
      setCommentFor(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Comment could not be sent.'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!commentFor) return;
    const q = query(collection(db, 'communityPosts', commentFor, 'comments'), orderBy('createdAt', 'asc'), limit(30));
    return onSnapshot(q, snap => setComments(current => ({
      ...current, [commentFor]: snap.docs.map(item => ({ id: item.id, ...item.data() } as { id: string; text: string; authorName: string })),
    })));
  }, [commentFor]);

  function showComments(post: CommunityPost) {
    setCommentFor(current => current === post.id ? null : post.id);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: 58, paddingHorizontal: 18 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>UNIVERSE-CITY</Text>
      <Text style={{ color: '#24231F', fontSize: 29, fontWeight: '800', marginTop: 8 }}>Community</Text>
      <Text style={{ color: '#77736B', fontSize: 14, marginTop: 5, marginBottom: 15 }}>Your campus conversation starts here.</Text>
      {!user ? <Pressable onPress={() => google.signIn()} disabled={!google.ready} style={{ backgroundColor: brown, borderRadius: 13, padding: 13, marginBottom: 12 }}><Text style={{ color: 'white', textAlign: 'center', fontWeight: '700' }}>Continue with Google to participate</Text></Pressable> : (
        <View style={{ backgroundColor: '#FFFEFC', borderColor: '#ECE8E0', borderWidth: 1, borderRadius: 16, padding: 13, marginBottom: 13 }}>
          <TextInput value={text} onChangeText={setText} multiline maxLength={280} placeholder="Share something with the community..." placeholderTextColor="#99948B" style={{ color: '#292720', minHeight: 64, fontSize: 15, textAlignVertical: 'top' }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: '#99948B', fontSize: 11 }}>{text.length}/280</Text>
            <Pressable onPress={publish} disabled={!text.trim() || busy} style={{ backgroundColor: brown, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 20, opacity: !text.trim() || busy ? 0.5 : 1 }}><Text style={{ color: 'white', fontWeight: '700' }}>{busy ? 'Posting…' : 'Post'}</Text></Pressable>
          </View>
        </View>
      )}
      {!!error && <Text style={{ color: '#A33B32', marginBottom: 10, fontSize: 12 }}>{error}</Text>}
      {loading ? <ActivityIndicator color={brown} style={{ marginTop: 30 }} /> : (
        <FlatList data={posts} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: 24 }} ListEmptyComponent={<Text style={{ color: '#77736B', padding: 18 }}>No community posts yet. Start the first conversation.</Text>} renderItem={({ item }) => (
          <View style={{ backgroundColor: '#FFFEFC', borderWidth: 1, borderColor: '#ECE8E0', borderRadius: 17, padding: 17, marginBottom: 12 }}>
            <Text style={{ color: '#292720', fontWeight: '800', fontSize: 14 }}>{profiles[item.authorUid]?.displayName || item.authorName || 'UniVerse-City member'}</Text>
            <Text style={{ color: '#38362F', fontSize: 15, lineHeight: 22, marginTop: 11 }}>{item.text}</Text>
            <Text style={{ color: '#99948B', fontSize: 11, marginTop: 13 }}>{item.createdAt?.toDate?.().toLocaleString() || 'Recently'}</Text>
            <View style={{ flexDirection: 'row', gap: 24, marginTop: 15 }}>
              <Pressable onPress={() => toggleLike(item)}><Text style={{ color: liked.includes(item.id) ? '#A33B32' : '#77736B', fontWeight: '700' }}>{liked.includes(item.id) ? '♥ Liked' : '♡ Like'}</Text></Pressable>
              <Pressable onPress={() => showComments(item)}><Text style={{ color: '#77736B', fontWeight: '700' }}>◯ Comments</Text></Pressable>
            </View>
            {commentFor === item.id && (
              <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: '#ECE8E0', paddingTop: 12 }}>
                {(comments[item.id] || []).map(comment => <Text key={comment.id} style={{ color: '#555149', fontSize: 13, marginBottom: 8 }}><Text style={{ fontWeight: '800' }}>{comment.authorName}: </Text>{comment.text}</Text>)}
                {user && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TextInput value={commentText} onChangeText={setCommentText} placeholder="Write a comment…" placeholderTextColor="#99948B" style={{ flex: 1, backgroundColor: '#F7F5F0', borderRadius: 10, padding: 10, color: '#292720' }} />
                  <Pressable onPress={() => sendComment(item)}><Text style={{ color: brown, fontWeight: '800' }}>Send</Text></Pressable>
                </View>}
              </View>
            )}
          </View>
        )} />
      )}
    </KeyboardAvoidingView>
  );
}
