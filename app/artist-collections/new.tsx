import { useLocalSearchParams } from 'expo-router';
import ArtistCollectionEditor from '../../src/screens/ArtistCollectionEditor';
export default function NewArtistCollectionScreen() {
  const { artist_id } = useLocalSearchParams<{ artist_id?: string }>();
  return <ArtistCollectionEditor initialArtistId={artist_id} />;
}
