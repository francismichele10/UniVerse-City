import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/src/firebase';

type CommunityPost = {
  id: string; text: string; authorName?: string; authorPhotoURL?: string | null;
  createdAt?: { toDate?: () => Date };
};

export default function CommunityScreen() {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const feed = query(collection(db, 'communityPosts'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limit(30));
    return onSnapshot(feed, snapshot => {
      setPosts(snapshot.docs.map(item => ({ id: item.id, ...item.data() } as CommunityPost)));
      setLoading(false);
      setError('');
    }, err => {
      console.error('Community feed:', err);
      setError('The Community feed could not be loaded. Check the Firestore index and security rules.');
      setLoading(false);
    });
  }, []);

  return (
    <View style={{ flex: 1, paddingTop: 58, paddingHorizontal: 18 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>UNIVERSE-CITY</Text>
      <Text style={{ color: '#24231F', fontSize: 29, fontWeight: '800', marginTop: 8 }}>Community</Text>
      <Text style={{ color: '#77736B', fontSize: 14, marginTop: 5, marginBottom: 18 }}>What’s happening around the student community.</Text>
      {loading ? <ActivityIndicator color="#76552F" style={{ marginTop: 30 }} /> : error ? <Text style={{ color: '#A33B32', padding: 16 }}>{error}</Text> : (
        <FlatList data={posts} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: 24 }} ListEmptyComponent={<Text style={{ color: '#77736B', padding: 18 }}>No community posts yet. Be the first to start a conversation on the website.</Text>} renderItem={({ item }) => (
          <View style={{ backgroundColor: '#FFFEFC', borderWidth: 1, borderColor: '#ECE8E0', borderRadius: 17, padding: 17, marginBottom: 12 }}>
            <Text style={{ color: '#292720', fontWeight: '800', fontSize: 14 }}>{item.authorName || 'UniVerse-City member'}</Text>
            <Text style={{ color: '#38362F', fontSize: 15, lineHeight: 22, marginTop: 11 }}>{item.text}</Text>
            <Text style={{ color: '#99948B', fontSize: 11, marginTop: 13 }}>{item.createdAt?.toDate?.().toLocaleString() || 'Recently'}</Text>
          </View>
        )} />
      )}
    </View>
  );
}
