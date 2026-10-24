import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';

export const ContentWidthContext = createContext<number | null>(null);

/** Width of the current screen after horizontal safe areas, including modal sizing. */
export function useContentWidth() {
  const contentWidth = useContext(ContentWidthContext);
  const { width } = useWindowDimensions();
  return contentWidth ?? width;
}
