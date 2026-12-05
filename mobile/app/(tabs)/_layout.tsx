import { Tabs } from 'expo-router';
import { Text } from 'react-native';

function TabIcon({ symbol, focused }: { symbol: string; focused: boolean }) {
  return <Text style={{ fontSize: 19, color: focused ? '#76552F' : '#99948B' }}>{symbol}</Text>;
}

export default function TabLayout() {
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarActiveTintColor: '#76552F',
      tabBarInactiveTintColor: '#99948B',
      tabBarStyle: { height: 66, paddingTop: 8, paddingBottom: 8, backgroundColor: '#FFFEFC', borderTopColor: '#EAE6DE' },
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
    }}>
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ focused }) => <TabIcon symbol="⌂" focused={focused} /> }} />
      <Tabs.Screen name="community" options={{ title: 'Community', tabBarIcon: ({ focused }) => <TabIcon symbol="◉" focused={focused} /> }} />
      <Tabs.Screen name="projects" options={{ title: 'Projects', tabBarIcon: ({ focused }) => <TabIcon symbol="▤" focused={focused} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ focused }) => <TabIcon symbol="○" focused={focused} /> }} />
    </Tabs>
  );
}
