import { useLocalSearchParams } from 'expo-router';
import { ArtistCollectionsScreen } from '../../src/screens/ArtistCollectionsScreen';

export default function ArtistCollectionsRoute() {
  const { artist_id } = useLocalSearchParams<{ artist_id?: string }>();
  return <ArtistCollectionsScreen artistId={artist_id} />;
}
