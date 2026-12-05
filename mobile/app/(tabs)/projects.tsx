import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Linking from 'expo-linking';
import { addDoc, collection, doc, limit, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db } from '@/src/firebase';
import { useGoogleSignIn } from '@/src/useGoogleSignIn';

type Project = {
  id: string; title: string; description: string; category: string; authorUid: string;
  authorName: string; authorPhotoURL?: string | null; department?: string; coverUrl?: string;
  pdfKey?: string; likeCount?: number; endorsementCount?: number; commentCount?: number;
  createdAt?: { toDate?: () => Date };
};
type ProjectComment = { id: string; uid: string; authorName: string; text: string; createdAt?: { toDate?: () => Date } };
const brown = '#76552F';
const origin = 'https://universecityhub.com';

export default function ProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [selected, setSelected] = useState<Project | null>(null);
  const [comments, setComments] = useState<ProjectComment[]>([]);
  const [liked, setLiked] = useState(false);
  const [endorsed, setEndorsed] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const google = useGoogleSignIn();

  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    // Match the website's approved-project query: filter by status, then sort locally.
    const approved = query(collection(db, 'projects'), where('status', '==', 'approved'), limit(60));
    return onSnapshot(approved, snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Project));
      rows.sort((a, b) => (b.createdAt?.toDate?.().getTime() || 0) - (a.createdAt?.toDate?.().getTime() || 0));
      setProjects(rows);
      setLoading(false); setError('');
    }, err => {
      console.error('Project catalogue:', err);
      setError('Projects could not be loaded. Please try again later.');
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!selected) return;
    const commentsQuery = query(collection(db, 'projects', selected.id, 'comments'), limit(40));
    return onSnapshot(commentsQuery, snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as ProjectComment));
      rows.sort((a, b) => (a.createdAt?.toDate?.().getTime() || 0) - (b.createdAt?.toDate?.().getTime() || 0));
      setComments(rows);
    }, () => setNotice('Comments could not be loaded.'));
  }, [selected?.id]);

  useEffect(() => {
    if (!selected || !user) { setLiked(false); setEndorsed(false); return; }
    const stopLike = onSnapshot(doc(db, 'projects', selected.id, 'likes', user.uid), snap => setLiked(snap.exists()));
    const stopEndorse = onSnapshot(doc(db, 'projects', selected.id, 'endorsements', user.uid), snap => setEndorsed(snap.exists()));
    return () => { stopLike(); stopEndorse(); };
  }, [selected?.id, user?.uid]);

  async function react(kind: 'like' | 'endorse') {
    if (!selected) return;
    if (!user) { await google.signIn(); return; }
    if (busy) return;
    setBusy(true); setNotice('');
    const field = kind === 'like' ? 'likeCount' : 'endorsementCount';
    const collectionName = kind === 'like' ? 'likes' : 'endorsements';
    const projectRef = doc(db, 'projects', selected.id);
    const reactionRef = doc(db, 'projects', selected.id, collectionName, user.uid);
    try {
      await runTransaction(db, async transaction => {
        const [projectSnap, reactionSnap] = await Promise.all([transaction.get(projectRef), transaction.get(reactionRef)]);
        if (!projectSnap.exists() || projectSnap.data().status !== 'approved') throw new Error('This project is no longer available.');
        const count = Number(projectSnap.data()[field]) || 0;
        if (reactionSnap.exists()) {
          transaction.delete(reactionRef);
          transaction.update(projectRef, { [field]: Math.max(0, count - 1) });
        } else {
          transaction.set(reactionRef, { uid: user.uid, createdAt: serverTimestamp() });
          transaction.update(projectRef, { [field]: count + 1 });
        }
      });
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Your reaction could not be saved.'); }
    finally { setBusy(false); }
  }

  async function sendComment() {
    if (!selected || !user || busy || !commentText.trim()) return;
    setBusy(true); setNotice('');
    try {
      await addDoc(collection(db, 'projects', selected.id, 'comments'), {
        uid: user.uid, authorName: user.displayName || 'UniVerse-City member',
        authorPhotoURL: user.photoURL || null, text: commentText.trim().slice(0, 500), createdAt: serverTimestamp(),
      });
      setCommentText('');
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Your comment could not be sent.'); }
    finally { setBusy(false); }
  }

  return (
    <View style={{ flex: 1, paddingTop: 58, paddingHorizontal: 18 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>BUILDING WHAT’S NEXT</Text>
      <Text style={{ color: '#24231F', fontSize: 30, fontWeight: '800', marginTop: 9 }}>Student Projects</Text>
      <Text style={{ color: '#77736B', fontSize: 14, lineHeight: 22, marginTop: 8, marginBottom: 18 }}>Discover student-built software, electronics, energy solutions and other ideas.</Text>
      {loading ? <ActivityIndicator color={brown} style={{ marginTop: 30 }} /> : error ? <Text style={{ color: '#A33B32', padding: 14 }}>{error}</Text> : (
        <FlatList data={projects} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: 25 }} ListEmptyComponent={<View style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 18 }}><Text style={{ color: '#292720', fontWeight: '800' }}>No approved projects yet.</Text><Text style={{ color: '#77736B', marginTop: 7, lineHeight: 21 }}>Approved student projects will appear here when the review team publishes them.</Text></View>} renderItem={({ item }) => (
          <Pressable onPress={() => { setSelected(item); setNotice(''); }} style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 17, marginBottom: 12 }}>
            <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{item.category?.toUpperCase() || 'STUDENT PROJECT'}</Text>
            <Text style={{ color: '#292720', fontSize: 18, fontWeight: '800', marginTop: 8 }}>{item.title}</Text>
            <Text numberOfLines={4} style={{ color: '#77736B', fontSize: 13, lineHeight: 20, marginTop: 8 }}>{item.description}</Text>
            <Text style={{ color: '#99948B', fontSize: 11, marginTop: 12 }}>{item.authorName}{item.department ? ' · ' + item.department : ''}</Text>
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 14 }}><Text style={{ color: brown, fontSize: 12, fontWeight: '700' }}>♥ {item.likeCount || 0} likes</Text><Text style={{ color: brown, fontSize: 12, fontWeight: '700' }}>✦ {item.endorsementCount || 0} endorsements</Text></View>
            <Text style={{ color: brown, fontSize: 11, fontWeight: '800', marginTop: 13 }}>VIEW PROJECT →</Text>
          </Pressable>
        )} />
      )}
      <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
        <View style={{ flex: 1, backgroundColor: '#FAF9F6', paddingTop: 48 }}>
          <View style={{ paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#ECE8E0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: '#292720', fontSize: 17, fontWeight: '800', flex: 1 }}>Project details</Text>
            <Pressable onPress={() => setSelected(null)}><Text style={{ color: brown, fontWeight: '800', padding: 8 }}>Close ✕</Text></Pressable>
          </View>
          {selected && <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
            {!!selected.coverUrl && <Image source={{ uri: selected.coverUrl.startsWith('http') ? selected.coverUrl : origin + selected.coverUrl }} style={{ width: '100%', height: 190, borderRadius: 16, marginBottom: 20, backgroundColor: '#EEE9E0' }} resizeMode="cover" />}
            <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{selected.category?.toUpperCase()}</Text>
            <Text style={{ color: '#292720', fontSize: 25, fontWeight: '800', marginTop: 9 }}>{selected.title}</Text>
            <Text style={{ color: '#77736B', fontSize: 12, marginTop: 8 }}>{selected.authorName}{selected.department ? ' · ' + selected.department : ''}</Text>
            <Text style={{ color: '#38362F', fontSize: 15, lineHeight: 24, marginTop: 20 }}>{selected.description}</Text>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 22 }}>
              <Pressable onPress={() => react('like')} disabled={busy} style={{ borderWidth: 1, borderColor: '#E5DED2', borderRadius: 12, padding: 12, flex: 1 }}><Text style={{ color: brown, textAlign: 'center', fontWeight: '800' }}>{liked ? '♥ Liked' : '♡ Like'} · {selected.likeCount || 0}</Text></Pressable>
              <Pressable onPress={() => react('endorse')} disabled={busy} style={{ borderWidth: 1, borderColor: '#E5DED2', borderRadius: 12, padding: 12, flex: 1 }}><Text style={{ color: brown, textAlign: 'center', fontWeight: '800' }}>{endorsed ? '✦ Endorsed' : '✧ Endorse'} · {selected.endorsementCount || 0}</Text></Pressable>
            </View>
            {!!selected.pdfKey && <Pressable onPress={() => void Linking.openURL(origin + '/api/projects/pdf?projectId=' + selected.id).catch(() => setNotice('The project PDF could not be opened.'))} style={{ backgroundColor: '#76552F', borderRadius: 12, padding: 14, marginTop: 12 }}><Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>Open project PDF ↗</Text></Pressable>}
            {!!notice && <Text style={{ color: '#A33B32', fontSize: 12, marginTop: 12 }}>{notice}</Text>}
            <Text style={{ color: '#292720', fontSize: 18, fontWeight: '800', marginTop: 28, marginBottom: 12 }}>Discussion</Text>
            {comments.map(comment => <View key={comment.id} style={{ backgroundColor: '#FFFEFC', borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#ECE8E0' }}><Text style={{ color: '#292720', fontWeight: '800', fontSize: 12 }}>{comment.authorName}</Text><Text style={{ color: '#555149', fontSize: 13, lineHeight: 19, marginTop: 5 }}>{comment.text}</Text></View>)}
            {user ? <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}><TextInput value={commentText} onChangeText={setCommentText} maxLength={500} placeholder="Add a comment…" placeholderTextColor="#99948B" style={{ flex: 1, backgroundColor: 'white', borderRadius: 10, padding: 12, color: '#292720', borderWidth: 1, borderColor: '#ECE8E0' }} /><Pressable onPress={sendComment} disabled={busy || !commentText.trim()} style={{ backgroundColor: brown, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' }}><Text style={{ color: 'white', fontWeight: '800' }}>Send</Text></Pressable></View> : <Pressable onPress={() => google.signIn()}><Text style={{ color: brown, fontWeight: '700', marginTop: 12 }}>Sign in to join the discussion</Text></Pressable>}
          </ScrollView>}
        </View>
      </Modal>
    </View>
  );
}
