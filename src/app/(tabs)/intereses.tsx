import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomTabInset, Spacing } from '@/constants/theme';
import { mockInterests } from '@/data/mock-interests';
import { useTheme } from '@/hooks/use-theme';

export default function InteresesScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [interests, setInterests] = useState(mockInterests);

  const toggleInterest = (id: string) => {
    setInterests((prev) =>
      prev.map((interest) =>
        interest.id === id ? { ...interest, selected: !interest.selected } : interest
      )
    );
  };

  return (
    <ScrollView
      style={[styles.scrollView, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.content,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top + Spacing.three,
          paddingBottom: insets.bottom + BottomTabInset + Spacing.three,
        },
      ]}
      showsVerticalScrollIndicator={false}>
      <Text style={[styles.title, { color: theme.text }]}>Intereses</Text>
      <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
        Elige los temas que quieres ver en tu feed.
      </Text>
      <View style={styles.chips}>
        {interests.map((interest) => (
          <Pressable
            key={interest.id}
            onPress={() => toggleInterest(interest.id)}
            style={[
              styles.chip,
              { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected },
              interest.selected && { backgroundColor: theme.backgroundSelected },
            ]}>
            <Text
              style={[
                styles.chipText,
                { color: interest.selected ? theme.text : theme.textSecondary },
              ]}>
              {interest.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 14,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Spacing.five,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '500',
  },
});
