import AsyncStorage from '@react-native-async-storage/async-storage';
import { manipulateAsync } from 'expo-image-manipulator';
import { dominantBackgroundColor, deriveArtistBackdropPalette, extractArtistBackgroundColor } from '../artistBackdrop';
import { parseColor, rgbToHsl } from '../color';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const mockReadPixels = jest.fn();
const mockDisposeImage = jest.fn();
const mockDisposeData = jest.fn();
const mockDelete = jest.fn();
jest.mock('@shopify/react-native-skia', () => ({
  AlphaType: { Unpremul: 3 }, ColorType: { RGBA_8888: 4 },
  Skia: {
    Data: { fromURI: jest.fn(async () => ({ dispose: mockDisposeData })) },
    Image: { MakeImageFromEncoded: () => ({ width: () => 64, height: () => 80, readPixels: mockReadPixels, dispose: mockDisposeImage }) },
  },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { PNG: 'png' },
  manipulateAsync: jest.fn(async () => ({ uri: 'file:///sample.png' })),
}));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ delete: mockDelete })) }));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockReadPixels.mockReturnValue(new Uint8Array([180, 40, 60, 255]));
});

const shades = (colors: number[][]) => colors.flatMap(([r, g, b, count]) => Array.from({ length: count }, () => [r, g, b, 255]).flat());

test('combines different red shades over a smaller uniform blue patch', () => {
  const result = dominantBackgroundColor(shades([[180, 30, 50, 30], [210, 60, 75, 30], [140, 20, 40, 30], [90, 150, 210, 45]]));
  const rgb = parseColor(result)!;
  expect(rgb.r).toBeGreaterThan(rgb.b * 2);
});

test('keeps blue when it covers most of the chromatic image', () => {
  const rgb = parseColor(dominantBackgroundColor(shades([[20, 80, 180, 70], [180, 30, 50, 30]])))!;
  expect(rgb.b).toBeGreaterThan(rgb.r * 2);
});

test('reduces white influence but preserves grayscale photos and ignores transparency', () => {
  expect(dominantBackgroundColor(shades([[255, 255, 255, 70], [180, 40, 60, 30]]))).toBe('#b4283c');
  const gray = parseColor(dominantBackgroundColor(shades([[30, 30, 30, 50], [220, 220, 220, 50]])))!;
  expect(gray.r).toBe(gray.g);
  expect(gray.g).toBe(gray.b);
  expect(dominantBackgroundColor([255, 0, 0, 0])).toBeNull();
});

test('always derives a dark palette with preserved hue and readable white text', () => {
  for (const source of ['#b4283c', '#245ab4', '#888888']) {
    const palette = deriveArtistBackdropPalette(source);
    const rgb = parseColor(palette.surfaceColor)!;
    const hsl = rgbToHsl(rgb);
    expect(palette.paletteIsDark).toBe(true);
    expect(palette.heroOverlayBottomColors[1]).toContain('0.88)');
    expect(hsl.l).toBeCloseTo(0.16, 2);
    if (source === '#888888') expect(hsl.s).toBe(0);
    else expect(hsl.h).toBeCloseTo(rgbToHsl(parseColor(source)!).h, 1);
    const channels = [rgb.r, rgb.g, rgb.b].map(c => c / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    expect(1.05 / (luminance + 0.05)).toBeGreaterThan(4.5);
  }
});

test('recomputes older cache versions and reuses the current version for the same URI', async () => {
  await AsyncStorage.setItem('artist-background-color:v1:file:///bg.jpg', '#3344aa');
  expect(await extractArtistBackgroundColor('file:///bg.jpg')).toBe('#b4283c');
  expect(await extractArtistBackgroundColor('file:///bg.jpg')).toBe('#b4283c');
  expect(manipulateAsync).toHaveBeenCalledTimes(1);
  expect(mockReadPixels).toHaveBeenCalledWith(0, 0, expect.objectContaining({ colorType: 4, alphaType: 3 }));
  expect(mockDisposeImage).toHaveBeenCalledTimes(1);
  expect(mockDisposeData).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledTimes(1);
  await extractArtistBackgroundColor('file:///replacement.jpg');
  expect(manipulateAsync).toHaveBeenCalledTimes(2);
});

test('reports pixel read failure, releases resources, and allows retry', async () => {
  mockReadPixels.mockReturnValueOnce(null);
  await expect(extractArtistBackgroundColor('file:///bg.jpg')).rejects.toThrow('无法读取背景图像素');
  expect(mockDisposeImage).toHaveBeenCalledTimes(1);
  expect(mockDisposeData).toHaveBeenCalledTimes(1);
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(await extractArtistBackgroundColor('file:///bg.jpg')).toBe('#b4283c');
});

test('keeps missing background colors dark as well', () => {
  expect(deriveArtistBackdropPalette(null)).toMatchObject({ paletteIsDark: true, surfaceColor: '#0f0a1e' });
});
