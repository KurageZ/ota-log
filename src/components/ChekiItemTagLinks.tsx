import { useAppTheme } from '../theme/appTheme';
import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { router } from 'expo-router';
import { useDB } from '../context/DBContext';
import type { ChekiTag } from '../repositories/ChekiTagRepository';

export function ChekiItemTagLinks({ itemId, onNavigate }: { itemId: string; onNavigate: () => void }) {
  const db = useDB();
  const { colors } = useAppTheme();
  const [tags, setTags] = useState<ChekiTag[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setTags([]); setError(null);
    db.chekiTags.findByItemId(itemId).then((rows) => { if (active) setTags(rows); })
      .catch((err: unknown) => { if (active) setError(String(err)); });
    return () => { active = false; };
  }, [db, itemId, reload]);
  if (tags.length === 0 && !error) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {tags.map((tag) => <TouchableOpacity key={tag.id} accessibilityRole="button" accessibilityLabel={`查看标签${tag.name}`} onPress={() => { onNavigate(); router.push(`/cheki-tags/${tag.id}`); }} style={{ maxWidth: '100%', minHeight: 44, justifyContent: 'center', backgroundColor: colors.cardAlt, borderRadius: 12, paddingHorizontal: 14 }}><Text style={{ color: colors.text }}>{tag.name}</Text></TouchableOpacity>)}
    {error ? <TouchableOpacity accessibilityRole="button" onPress={() => setReload((value) => value + 1)} style={{ minHeight: 44 }}><Text selectable style={{ color: colors.text }}>标签加载失败，点击重试：{error}</Text></TouchableOpacity> : null}
  </View>;
}
