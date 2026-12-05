import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '@/src/firebase';

export default function ProfileScreen() {
  const [user, setUser] = useState(auth.currentUser);
  const [ready, setReady] = useState(false);
  useEffect(() => onAuthStateChanged(auth, current => { setUser(current); setReady(true); }), []);
  return (
    <View style={{ flex: 1, padding: 22, paddingTop: 62 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>YOUR ACCOUNT</Text>
      <Text style={{ color: '#24231F', fontSize: 30, fontWeight: '800', marginTop: 9 }}>Profile</Text>
      {!ready ? <ActivityIndicator color="#76552F" style={{ marginTop: 25 }} /> : user ? (
        <View style={{ marginTop: 24, backgroundColor: '#FFFEFC', borderRadius: 18, padding: 18, borderWidth: 1, borderColor: '#ECE8E0' }}>
          <Text style={{ color: '#292720', fontSize: 17, fontWeight: '800' }}>{user.displayName || 'UniVerse-City member'}</Text>
          <Text style={{ color: '#77736B', fontSize: 13, marginTop: 5 }}>{user.email}</Text>
          <Text onPress={() => signOut(auth)} style={{ color: '#A33B32', fontWeight: '700', marginTop: 24 }}>Sign out</Text>
        </View>
      ) : <Text style={{ color: '#77736B', marginTop: 18 }}>Sign-in will be enabled after the Google OAuth client IDs are configured for the mobile app.</Text>}
    </View>
  );
}
