import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '@/src/firebase';

type Project = { id: string; title: string; description: string; category: string; authorName?: string; department?: string; coverUrl?: string; likeCount?: number; endorsementCount?: number };

export default function ProjectsScreen() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    const approved = query(collection(db, 'projects'), where('status', '==', 'approved'), orderBy('createdAt', 'desc'), limit(50));
    return onSnapshot(approved, snapshot => {
      setProjects(snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Project)));
      setLoading(false); setError('');
    }, err => {
      console.error('Project catalogue:', err);
      setError('Projects could not be loaded. Please try again later.');
      setLoading(false);
    });
  }, []);

  return (
    <View style={{ flex: 1, paddingTop: 58, paddingHorizontal: 18 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>BUILDING WHAT’S NEXT</Text>
      <Text style={{ color: '#24231F', fontSize: 30, fontWeight: '800', marginTop: 9 }}>Student Projects</Text>
      <Text style={{ color: '#77736B', fontSize: 14, lineHeight: 22, marginTop: 8, marginBottom: 18 }}>Discover student-built software, electronics, energy solutions and other ideas.</Text>
      {loading ? <ActivityIndicator color="#76552F" style={{ marginTop: 30 }} /> : error ? <Text style={{ color: '#A33B32', padding: 14 }}>{error}</Text> : (
        <FlatList data={projects} keyExtractor={item => item.id} contentContainerStyle={{ paddingBottom: 25 }} ListEmptyComponent={<View style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 18 }}><Text style={{ color: '#292720', fontWeight: '800' }}>The project gallery is getting ready.</Text><Text style={{ color: '#77736B', marginTop: 7, lineHeight: 21 }}>Approved student projects will appear here as they are published on UniVerse-City.</Text></View>} renderItem={({ item }) => (
          <View style={{ backgroundColor: '#FFFEFC', borderRadius: 17, borderWidth: 1, borderColor: '#ECE8E0', padding: 17, marginBottom: 12 }}>
            <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '800', letterSpacing: 1 }}>{item.category?.toUpperCase() || 'STUDENT PROJECT'}</Text>
            <Text style={{ color: '#292720', fontSize: 18, fontWeight: '800', marginTop: 8 }}>{item.title}</Text>
            <Text numberOfLines={5} style={{ color: '#77736B', fontSize: 13, lineHeight: 20, marginTop: 8 }}>{item.description}</Text>
            {!!item.department && <Text style={{ color: '#99948B', fontSize: 11, marginTop: 12 }}>{item.department}</Text>}
            <View style={{ flexDirection: 'row', gap: 18, marginTop: 14 }}><Text style={{ color: '#76552F', fontSize: 12, fontWeight: '700' }}>♥ {item.likeCount || 0} likes</Text><Text style={{ color: '#76552F', fontSize: 12, fontWeight: '700' }}>✦ {item.endorsementCount || 0} endorsements</Text></View>
          </View>
        )} />
      )}
    </View>
  );
}
