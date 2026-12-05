import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, getDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/src/firebase';
import { useGoogleSignIn } from '@/src/useGoogleSignIn';

const brown = '#76552F';

export default function ProfileScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<{ displayName: string; username: string } | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const google = useGoogleSignIn();

  useEffect(() => onAuthStateChanged(auth, async current => {
    setUser(current); setReady(true);
    if (!current) { setProfile(null); return; }
    setDisplayName(current.displayName || '');
    const snap = await getDoc(doc(db, 'communityProfiles', current.uid));
    if (snap.exists()) {
      const data = snap.data();
      setProfile({ displayName: data.displayName, username: data.username });
      setDisplayName(data.displayName); setUsername(data.username);
    } else setProfile(null);
  }), []);

  async function createProfile() {
    if (!user || saving) return;
    const name = displayName.trim();
    const handle = username.trim().replace(/^@/, '').toLowerCase();
    if (name.length < 2 || name.length > 60 || !/^[a-z0-9_]{3,20}$/.test(handle)) {
      setNotice('Use a display name of 2–60 characters and a username of 3–20 letters, numbers or underscores.');
      return;
    }
    setSaving(true); setNotice('');
    try {
      const profileRef = doc(db, 'communityProfiles', user.uid);
      const usernameRef = doc(db, 'communityUsernames', handle);
      await runTransaction(db, async transaction => {
        const existing = await transaction.get(profileRef);
        const reserved = await transaction.get(usernameRef);
        if (existing.exists()) throw new Error('A Community profile already exists.');
        if (reserved.exists()) throw new Error('That username is already taken.');
        transaction.set(usernameRef, { uid: user.uid, username: handle, createdAt: serverTimestamp() });
        transaction.set(profileRef, {
          uid: user.uid, displayName: name, username: handle, photoURL: user.photoURL || null,
          verified: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
        });
      });
      setProfile({ displayName: name, username: handle });
      setNotice('Your Community profile is ready.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Profile could not be saved.'); }
    finally { setSaving(false); }
  }

  return (
    <View style={{ flex: 1, padding: 22, paddingTop: 62 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>YOUR ACCOUNT</Text>
      <Text style={{ color: '#24231F', fontSize: 30, fontWeight: '800', marginTop: 9 }}>Profile</Text>
      {!ready ? <ActivityIndicator color={brown} style={{ marginTop: 25 }} /> : user ? (
        <View style={{ marginTop: 24, backgroundColor: '#FFFEFC', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8E0' }}>
          <Text style={{ color: '#292720', fontSize: 17, fontWeight: '800' }}>{user.displayName || 'UniVerse-City member'}</Text>
          <Text style={{ color: '#77736B', fontSize: 13, marginTop: 5 }}>{user.email}</Text>
          {!profile && <>
            <Text style={{ color: '#292720', fontSize: 16, fontWeight: '800', marginTop: 25 }}>Set up your Community profile</Text>
            <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Display name" placeholderTextColor="#99948B" style={{ marginTop: 13, padding: 12, borderRadius: 10, backgroundColor: '#F7F5F0', color: '#292720' }} />
            <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="username (no @)" placeholderTextColor="#99948B" style={{ marginTop: 9, padding: 12, borderRadius: 10, backgroundColor: '#F7F5F0', color: '#292720' }} />
            <Pressable onPress={createProfile} disabled={saving} style={{ backgroundColor: brown, borderRadius: 12, padding: 13, marginTop: 13, opacity: saving ? 0.6 : 1 }}><Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>{saving ? 'Saving…' : 'Create profile'}</Text></Pressable>
          </>}
          {profile && <Text style={{ color: '#77736B', marginTop: 12 }}>@{profile.username}</Text>}
          {!!notice && <Text style={{ color: notice.includes('ready') ? '#36744A' : '#A33B32', fontSize: 12, marginTop: 12 }}>{notice}</Text>}
          <Text onPress={() => signOut(auth)} style={{ color: '#A33B32', fontWeight: '700', marginTop: 24 }}>Sign out</Text>
        </View>
      ) : (
        <View style={{ marginTop: 24, backgroundColor: '#FFFEFC', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8E0' }}>
          <Text style={{ color: '#77736B', lineHeight: 22 }}>Sign in with the same Google account you use on UniVerse-City to create your Community profile and participate.</Text>
          <Pressable onPress={() => google.signIn()} disabled={!google.ready} style={{ backgroundColor: brown, borderRadius: 12, padding: 14, marginTop: 18 }}><Text style={{ color: 'white', textAlign: 'center', fontWeight: '800' }}>Continue with Google</Text></Pressable>
        </View>
      )}
    </View>
  );
}
