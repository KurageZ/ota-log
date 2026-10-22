import { useLocalSearchParams } from 'expo-router';
import ArtistCollectionEditor from '../../../src/screens/ArtistCollectionEditor';
export default function EditArtistCollectionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ArtistCollectionEditor id={id} />;
}
