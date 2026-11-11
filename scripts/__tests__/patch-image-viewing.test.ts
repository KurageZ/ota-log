import fs from 'fs';
import path from 'path';
import vm from 'vm';

const scriptDirectory = path.resolve(__dirname, '..');
const packageDirectory = path.resolve(scriptDirectory, '../node_modules/react-native-image-viewing');
const patch = fs.readFileSync(path.join(scriptDirectory, 'patch-react-native-image-viewing.js'), 'utf8');

test.each(['original', 'tap-only', 'previous', 'current'])('updates %s viewer callbacks and remains idempotent', (version) => {
  const viewerPath = path.join(packageDirectory, 'dist/ImageViewing.js');
  let source = fs.readFileSync(viewerPath, 'utf8');
  if (version !== 'current') {
    source = source.replace('onTap, onSwipeClose, onImageLoad, imageHidden,', version === 'original' ? '' : version === 'tap-only' ? 'onTap,' : 'onTap, onImageLoad, imageHidden,');
    // Keep the original function signature's spacing after removing optional callbacks.
    source = source.replace('onLongPress = () => { },  onImageIndexChange', 'onLongPress = () => { }, onImageIndexChange');
    source = source.replace('onRequestClose={onSwipeClose ?? onRequestCloseEnhanced}', 'onRequestClose={onRequestCloseEnhanced}');
    source = source.replace('onRequestClose={onRequestClose} supportedOrientations', 'onRequestClose={onRequestCloseEnhanced} supportedOrientations');
  }
  if (version === 'original' || version === 'tap-only') {
    source = source.replace('renderItem={({ item: imageSrc, index })', 'renderItem={({ item: imageSrc })');
    source = source.replace(' onLoad={() => { if (typeof onImageLoad === "function") { onImageLoad(index); } }} imageHidden={imageHidden}', '');
    if (version === 'original') source = source.replace(' onTap={onTap}', '');
  }
  const iosItemPath = path.join(packageDirectory, 'dist/components/ImageItem/ImageItem.ios.js');
  const iosSource = fs.readFileSync(iosItemPath, 'utf8');
  const files = new Map<string, string>([
    [viewerPath, source],
    [iosItemPath, version === 'current' ? iosSource : iosSource.replace('}, [onZoom, onRequestClose, swipeToCloseEnabled]);', '}, [scaled]);')],
  ]);
  const writeFileSync = jest.fn((file: string, value: string) => { files.set(file, value); });
  const run = () => vm.runInNewContext(patch, {
    __dirname: scriptDirectory,
    require: (name: string) => name === 'fs' ? {
      existsSync: fs.existsSync,
      readFileSync: (file: string) => files.get(file) ?? fs.readFileSync(file, 'utf8'),
      writeFileSync,
    } : require(name),
    console: { log: jest.fn(), warn: jest.fn() },
  });
  run();
  expect(files.get(viewerPath)).toContain('onRequestClose={onSwipeClose ?? onRequestCloseEnhanced}');
  expect(files.get(viewerPath)).toContain('onRequestClose={onRequestClose} supportedOrientations');
  expect(files.get(iosItemPath)).toContain('}, [onZoom, onRequestClose, swipeToCloseEnabled]);');
  writeFileSync.mockClear();
  run();
  expect(writeFileSync).not.toHaveBeenCalled();
});
