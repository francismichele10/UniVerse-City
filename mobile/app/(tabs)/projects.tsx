import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import * as Linking from 'expo-linking';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { addDoc, collection, doc, limit, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, db } from '@/src/firebase';
import { useGoogleSignIn } from '@/src/useGoogleSignIn';

type Project = {
  id: string; title: string; description: string; category: string; authorUid: string;
  authorName: string; authorPhotoURL?: string | null; department?: string; coverUrl?: string;
  pdfKey?: string; coverKey?: string; status?: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string; likeCount?: number; endorsementCount?: number; commentCount?: number;
  createdAt?: { toDate?: () => Date };
};
type ProjectComment = { id: string; uid: string; authorName: string; text: string; createdAt?: { toDate?: () => Date } };
type PickedFile = { uri: string; name: string; mimeType: string; size: number };
const brown = '#76552F';
const origin = 'https://universecityhub.com';
const maxBytes = 20 * 1024 * 1024;

async function uploadPickedFile(file: PickedFile, user: User) {
  const token = await user.getIdToken();
  const local = await fetch(file.uri);
  if (!local.ok) throw new Error('The selected file could not be read from this device.');
  const blob = await local.blob();
  if (!blob.size || blob.size > maxBytes) throw new Error('Files must be 20 MB or smaller.');
  if (file.mimeType === 'application/pdf' && blob.size > 5 * 1024 * 1024) {
    const start = await fetch(origin + '/api/projects/upload?action=start', {
      method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentType: 'application/pdf' }),
    });
    if (!start.ok) throw new Error(await start.text() || 'Could not start the PDF upload.');
    const { objectKey, uploadId } = await start.json() as { objectKey: string; uploadId: string };
    const parts: Array<{ partNumber: number; etag: string }> = [];
    try {
      const chunkSize = 4 * 1024 * 1024;
      for (let offset = 0, partNumber = 1; offset < blob.size; offset += chunkSize, partNumber++) {
        const response = await fetch(origin + '/api/projects/upload?action=part', {
          method: 'PUT',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream',
            'X-Object-Key': objectKey, 'X-Upload-Id': uploadId, 'X-Part-Number': String(partNumber) },
          body: blob.slice(offset, Math.min(offset + chunkSize, blob.size)),
        });
        if (!response.ok) throw new Error(await response.text() || 'A PDF upload part failed.');
        parts.push(await response.json() as { partNumber: number; etag: string });
      }
      const complete = await fetch(origin + '/api/projects/upload?action=complete', {
        method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json',
          'X-Object-Key': objectKey, 'X-Upload-Id': uploadId },
        body: JSON.stringify({ parts, size: blob.size }),
      });
      if (!complete.ok) throw new Error(await complete.text() || 'Could not complete the PDF upload.');
      return (await complete.json() as { objectKey: string }).objectKey;
    } catch (error) {
      await fetch(origin + '/api/projects/upload?action=abort', {
        method: 'PUT', headers: { Authorization: 'Bearer ' + token, 'X-Object-Key': objectKey, 'X-Upload-Id': uploadId },
      }).catch(() => undefined);
      throw error;
    }
  }
  const response = await fetch(origin + '/api/projects/upload', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': file.mimeType, 'X-File-Name': file.name },
    body: blob,
  });
  if (!response.ok) throw new Error(await response.text() || 'The file upload failed.');
  return (await response.json() as { objectKey: string }).objectKey;
}

export default function ProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [myProjects, setMyProjects] = useState<Project[]>([]);
  const [categories, setCategories] = useState<string[]>(['Software', 'Electronics', 'Energy', 'Others']);
  const [category, setCategory] = useState('Software');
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
  const [submitOpen, setSubmitOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('');
  const [pdf, setPdf] = useState<PickedFile | null>(null);
  const [cover, setCover] = useState<PickedFile | null>(null);
  const google = useGoogleSignIn();

  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    const approved = query(collection(db, 'projects'), where('status', '==', 'approved'), limit(60));
    return onSnapshot(approved, snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Project));
      rows.sort((a, b) => (b.createdAt?.toDate?.().getTime() || 0) - (a.createdAt?.toDate?.().getTime() || 0));
      setProjects(rows); setLoading(false); setError('');
    }, err => {
      console.error('Project catalogue:', err);
      setError('Projects could not be loaded. Please try again later.'); setLoading(false);
    });
  }, []);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { getDoc } = await import('firebase/firestore');
        const snap = await getDoc(doc(db, 'settings', 'projectCategories'));
        const values = snap.exists() && Array.isArray(snap.data().categories)
          ? [...new Set((snap.data().categories as unknown[]).filter((v): v is string => typeof v === 'string' && Boolean(v.trim())).map(v => v.trim()))]
          : ['Software', 'Electronics', 'Energy', 'Others'];
        if (active && values.length) { setCategories(values); setCategory(values[0]); }
      } catch { /* Keep the website's default categories available offline. */ }
    })();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!user) { setMyProjects([]); return; }
    const mine = query(collection(db, 'projects'), where('authorUid', '==', user.uid), limit(30));
    return onSnapshot(mine, snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Project));
      rows.sort((a, b) => (b.createdAt?.toDate?.().getTime() || 0) - (a.createdAt?.toDate?.().getTime() || 0));
      setMyProjects(rows);
    }, err => console.warn('Could not load your project submissions:', err));
  }, [user?.uid]);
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

  async function choosePdf() {
    const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true });
    if (result.canceled || !result.assets?.[0]) return;
    const file = result.assets[0];
    if (file.size && file.size > maxBytes) { setError('PDF files must be 20 MB or smaller.'); return; }
    setPdf({ uri: file.uri, name: file.name, mimeType: 'application/pdf', size: file.size || 0 });
    setError('');
  }
  async function chooseCover() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { setError('Allow photo-library access to choose a project cover.'); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (result.canceled || !result.assets?.[0]) return;
    const file = result.assets[0];
    const mimeType = file.mimeType || 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) { setError('Choose a JPG, PNG or WebP image.'); return; }
    if (file.fileSize && file.fileSize > 5 * 1024 * 1024) { setError('Cover images must be 5 MB or smaller.'); return; }
    setCover({ uri: file.uri, name: file.fileName || 'project-cover', mimeType, size: file.fileSize || 0 });
    setError('');
  }
  function resetSubmission() {
    setTitle(''); setDescription(''); setDepartment(''); setPdf(null); setCover(null); setError('');
  }
  async function submitProject() {
    if (!user) { await google.signIn(); return; }
    if (!user.displayName?.trim()) { setError('Your Google account needs a display name before submitting.'); return; }
    if (title.trim().length < 4 || title.trim().length > 100) { setError('Project titles must be between 4 and 100 characters.'); return; }
    if (description.trim().length < 30 || description.trim().length > 1200) { setError('Descriptions must be between 30 and 1,200 characters.'); return; }
    if (!categories.includes(category)) { setError('Choose a valid project category.'); return; }
    if (!pdf) { setError('Attach your project PDF.'); return; }
    if (!cover) { setError('Choose a cover image for your project.'); return; }
    setBusy(true); setError('');
    try {
      const [pdfKey, coverKey] = await Promise.all([uploadPickedFile(pdf, user), uploadPickedFile(cover, user)]);
      const projectRef = doc(collection(db, 'projects'));
      await setDoc(projectRef, {
        title: title.trim(), description: description.trim(), category,
        authorUid: user.uid, authorName: user.displayName.trim(), authorPhotoURL: user.photoURL || null,
        department: department.trim() || 'Not specified',
        coverUrl: `/api/projects/cover?projectId=${projectRef.id}`, coverKey, pdfKey,
        status: 'pending', likeCount: 0, endorsementCount: 0, commentCount: 0,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
      resetSubmission(); setSubmitOpen(false); setNotice('Your project has been submitted for administrator review.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Your project could not be submitted.'); }
    finally { setBusy(false); }
  }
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
        if (reactionSnap.exists()) { transaction.delete(reactionRef); transaction.update(projectRef, { [field]: Math.max(0, count - 1) }); }
        else { transaction.set(reactionRef, { uid: user.uid, createdAt: serverTimestamp() }); transaction.update(projectRef, { [field]: count + 1 }); }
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
      <View style={{ flexDirection: 'row', gap: 9, marginBottom: 14 }}>
        <Pressable onPress={() => { if (!user) void google.signIn(); else { setError(''); setSubmitOpen(true); } }} style={{ flex: 1, backgroundColor: brown, borderRadius: 12, padding: 13 }}>
          <Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>＋ Submit a project</Text>
        </Pressable>
      </View>
      {!!notice && !selected && <Text style={{ color: '#456447', fontSize: 12, marginBottom: 10 }}>{notice}</Text>}
      {user && myProjects.length > 0 && <View style={{ marginBottom: 14, backgroundColor: '#F1EEE7', borderRadius: 13, padding: 12 }}>
        <Text style={{ color: '#292720', fontWeight: '800', marginBottom: 7 }}>Your submissions</Text>
        {myProjects.slice(0, 3).map(item => <View key={item.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 4 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: '#555149', fontSize: 12 }}>{item.title}</Text>
          <Text style={{ color: item.status === 'approved' ? '#456447' : item.status === 'rejected' ? '#A33B32' : '#8A755B', fontSize: 11, fontWeight: '800' }}>{(item.status || 'pending').toUpperCase()}</Text>
        </View>)}
        {myProjects.find(item => item.status === 'rejected' && item.rejectionReason) && <Text style={{ color: '#A33B32', fontSize: 11, marginTop: 6 }}>Review note: {myProjects.find(item => item.status === 'rejected')?.rejectionReason}</Text>}
      </View>}
      {loading ? <ActivityIndicator color={brown} style={{ marginTop: 30 }} /> : error ? <Text style={{ color: '#A33B32', padding: 14 }}>{error}</Text> : (
        <FlatList data={projects} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: 25 }} ListEmptyComponent={<View style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 18 }}><Text style={{ color: '#292720', fontWeight: '800' }}>No approved projects yet.</Text><Text style={{ color: '#77736B', marginTop: 7, lineHeight: 21 }}>Approved student projects will appear here when the review team publishes them.</Text></View>} renderItem={({ item }) => (
          <Pressable onPress={() => { setSelected(item); setNotice(''); }} style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 17, marginBottom: 12 }}>
            {!!item.coverUrl && <Image source={{ uri: item.coverUrl.startsWith('http') ? item.coverUrl : origin + item.coverUrl }} style={{ width: '100%', height: 150, borderRadius: 12, marginBottom: 12, backgroundColor: '#EEE9E0' }} resizeMode="cover" />}
            <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{item.category?.toUpperCase() || 'STUDENT PROJECT'}</Text>
            <Text style={{ color: '#292720', fontSize: 18, fontWeight: '800', marginTop: 8 }}>{item.title}</Text>
            <Text numberOfLines={4} style={{ color: '#77736B', fontSize: 13, lineHeight: 20, marginTop: 8 }}>{item.description}</Text>
            <Text style={{ color: '#99948B', fontSize: 11, marginTop: 12 }}>{item.authorName}{item.department ? ' · ' + item.department : ''}</Text>
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 14 }}><Text style={{ color: brown, fontSize: 12, fontWeight: '700' }}>♥ {item.likeCount || 0} likes</Text><Text style={{ color: brown, fontSize: 12, fontWeight: '700' }}>✦ {item.endorsementCount || 0} endorsements</Text></View>
            <Text style={{ color: brown, fontSize: 11, fontWeight: '800', marginTop: 13 }}>VIEW PROJECT →</Text>
          </Pressable>
        )} />
      )}
      <Modal visible={submitOpen} animationType="slide" onRequestClose={() => { if (!busy) setSubmitOpen(false); }}>
        <View style={{ flex: 1, backgroundColor: '#FAF9F6', paddingTop: 48 }}>
          <View style={{ paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#ECE8E0', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: '#292720', fontSize: 18, fontWeight: '800' }}>Submit a project</Text>
            <Pressable disabled={busy} onPress={() => setSubmitOpen(false)}><Text style={{ color: brown, fontWeight: '800', padding: 8 }}>Close ✕</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 50 }}>
            <Text style={{ color: '#77736B', fontSize: 13, lineHeight: 21, marginBottom: 18 }}>Your submission will remain private until an administrator reviews and approves it.</Text>
            <Text style={label}>Project title</Text>
            <TextInput value={title} onChangeText={setTitle} maxLength={100} placeholder="Give your project a clear title" style={input} placeholderTextColor="#99948B" />
            <Text style={label}>Category</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {categories.map(item => <Pressable key={item} onPress={() => setCategory(item)} style={{ borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9, backgroundColor: category === item ? brown : '#EEEAE2' }}><Text style={{ color: category === item ? 'white' : '#555149', fontSize: 12, fontWeight: '700' }}>{item}</Text></Pressable>)}
            </View>
            <Text style={label}>Department (optional)</Text>
            <TextInput value={department} onChangeText={setDepartment} maxLength={100} placeholder="Your department" style={input} placeholderTextColor="#99948B" />
            <Text style={label}>Project description</Text>
            <TextInput value={description} onChangeText={setDescription} maxLength={1200} multiline textAlignVertical="top" placeholder="Explain the problem, your solution and how it works (30–1,200 characters)." style={[input, { minHeight: 125 }]} placeholderTextColor="#99948B" />
            <Text style={label}>Project cover image</Text>
            <Pressable onPress={() => void chooseCover()} style={fileButton}><Text style={{ color: brown, fontWeight: '800' }}>{cover ? '✓ ' + cover.name : 'Choose cover image (JPG, PNG or WebP)'}</Text></Pressable>
            <Text style={label}>Project document (PDF)</Text>
            <Pressable onPress={() => void choosePdf()} style={fileButton}><Text style={{ color: brown, fontWeight: '800' }}>{pdf ? '✓ ' + pdf.name : 'Choose PDF document (up to 20 MB)'}</Text></Pressable>
            {!!error && <Text style={{ color: '#A33B32', fontSize: 12, lineHeight: 19, marginTop: 12 }}>{error}</Text>}
            <Pressable onPress={() => void submitProject()} disabled={busy} style={{ backgroundColor: brown, borderRadius: 13, padding: 15, marginTop: 20, opacity: busy ? 0.6 : 1 }}>
              {busy ? <ActivityIndicator color="white" /> : <Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>Submit for review</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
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
            {!!selected.pdfKey && <Pressable onPress={() => void Linking.openURL(origin + '/api/projects/pdf?projectId=' + selected.id).catch(() => setNotice('The project PDF could not be opened.'))} style={{ backgroundColor: brown, borderRadius: 12, padding: 14, marginTop: 12 }}><Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>Open project PDF ↗</Text></Pressable>}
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

const label = { color: '#555149', fontSize: 12, fontWeight: '800' as const, marginBottom: 7, marginTop: 15 };
const input = { backgroundColor: 'white', borderWidth: 1, borderColor: '#E7E1D7', borderRadius: 11, padding: 13, color: '#292720', marginBottom: 4 } as const;
const fileButton = { backgroundColor: '#F0ECE4', borderRadius: 11, borderWidth: 1, borderColor: '#E4DCCE', padding: 14, marginBottom: 4 } as const;
