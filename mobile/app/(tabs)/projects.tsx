import { Text, View } from 'react-native';

export default function ProjectsScreen() {
  return (
    <View style={{ flex: 1, padding: 22, paddingTop: 62 }}>
      <Text style={{ color: '#8A755B', fontSize: 11, fontWeight: '700', letterSpacing: 2 }}>BUILDING WHAT’S NEXT</Text>
      <Text style={{ color: '#24231F', fontSize: 30, fontWeight: '800', marginTop: 9 }}>Student Projects</Text>
      <Text style={{ color: '#77736B', fontSize: 15, lineHeight: 23, marginTop: 10 }}>Explore student-built software, electronics, energy solutions and other ideas.</Text>
      <View style={{ marginTop: 26, backgroundColor: '#FFFEFC', borderRadius: 18, borderWidth: 1, borderColor: '#ECE8E0', padding: 18 }}>
        <Text style={{ color: '#76552F', fontSize: 14, fontWeight: '800' }}>Project library</Text>
        <Text style={{ color: '#77736B', fontSize: 13, lineHeight: 20, marginTop: 7 }}>The mobile project catalogue and submission flow are being connected to the existing UniVerse-City project records.</Text>
      </View>
    </View>
  );
}
