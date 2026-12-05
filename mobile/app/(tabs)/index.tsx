import { Link } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

const tiles = [
  { title: 'Community', detail: 'Join conversations and share your voice.', href: '/community', mark: '◉' as const },
  { title: 'Student Projects', detail: 'Discover ideas built by students.', href: '/projects', mark: '▤' as const },
];

export default function HomeScreen() {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 22, paddingTop: 58, paddingBottom: 36 }}>
      <Text style={{ color: '#8A755B', fontSize: 12, letterSpacing: 2.4, fontWeight: '700' }}>EVERY VOICE HAS A STORY</Text>
      <Text style={{ color: '#24231F', fontSize: 34, lineHeight: 40, fontWeight: '800', marginTop: 12 }}>Your campus.{ '\n' }Your community.</Text>
      <Text style={{ color: '#77736B', fontSize: 15, lineHeight: 23, marginTop: 12, maxWidth: 330 }}>A space for student stories, ideas, conversations and the projects shaping tomorrow.</Text>
      <View style={{ backgroundColor: '#76552F', borderRadius: 22, padding: 22, marginTop: 28 }}>
        <Text style={{ color: '#E9DCCB', fontSize: 12, fontWeight: '700', letterSpacing: 1.5 }}>WELCOME TO</Text>
        <Text style={{ color: '#FFFFFF', fontSize: 27, fontWeight: '800', marginTop: 7 }}>UniVerse-City</Text>
        <Text style={{ color: '#F2EAE0', fontSize: 14, lineHeight: 21, marginTop: 8 }}>Built with purpose. Driven by student voices.</Text>
      </View>
      <Text style={{ color: '#292720', fontSize: 20, fontWeight: '800', marginTop: 32, marginBottom: 14 }}>Explore</Text>
      {tiles.map(tile => (
        <Link key={tile.title} href={tile.href} asChild>
          <View style={{ backgroundColor: '#FFFEFC', borderWidth: 1, borderColor: '#ECE8E0', borderRadius: 18, padding: 18, marginBottom: 12 }}>
            <Text style={{ color: '#76552F', fontSize: 22 }}>{tile.mark}</Text>
            <Text style={{ color: '#292720', fontSize: 17, fontWeight: '800', marginTop: 10 }}>{tile.title}</Text>
            <Text style={{ color: '#77736B', fontSize: 13, marginTop: 5 }}>{tile.detail}</Text>
          </View>
        </Link>
      ))}
    </ScrollView>
  );
}
