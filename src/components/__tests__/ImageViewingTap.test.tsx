import React from 'react';
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { transformSync } from '@babel/core';

let handlers: Record<string, (...args: any[]) => void>;
const source = fs.readFileSync(path.resolve(__dirname, '../../../node_modules/react-native-image-viewing/dist/hooks/usePanResponder.js'), 'utf8');
const compiled = transformSync(source, { babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'] })!.code!;
const exportsObject: { default?: (props: any) => unknown } = {};
vm.runInNewContext(compiled, {
  exports: exportsObject, Date: { now: () => Date.now() },
  setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
  clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
  require: (name: string) => name === '../utils' ? {
    createPanResponder: (value: typeof handlers) => { handlers = value; return { panHandlers: {} }; },
    getImageDimensionsByTranslate: () => ({ width: 100, height: 100 }),
    getImageTranslate: () => ({ x: 0, y: 0 }),
  } : require(name),
});
const usePanResponder = exportsObject.default!;

function Harness({ onTap }: { onTap: () => void }) {
  usePanResponder({ initialScale: 1, initialTranslate: { x: 0, y: 0 }, onZoom: jest.fn(),
    doubleTapToZoomEnabled: true, onLongPress: jest.fn(), delayLongPress: 800, onTap });
  return null;
}

test('Android single taps wait, while double taps and drags do not toggle controls', () => {
  jest.useFakeTimers();
  const onTap = jest.fn();
  let tree: ReactTestRenderer;
  act(() => { tree = create(<Harness onTap={onTap} />); });
  const event = { nativeEvent: { touches: [{ pageX: 50, pageY: 50 }] } };
  const gesture = { numberActiveTouches: 1, dx: 0, dy: 0 };
  const tap = () => { handlers.onGrant(event, gesture); handlers.onStart(event, gesture); handlers.onRelease(); };
  act(tap);
  expect(onTap).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(301));
  expect(onTap).toHaveBeenCalledTimes(1);
  onTap.mockClear();
  act(tap);
  act(() => jest.advanceTimersByTime(50));
  act(tap);
  act(() => jest.advanceTimersByTime(400));
  expect(onTap).not.toHaveBeenCalled();
  act(() => {
    handlers.onGrant(event, gesture); handlers.onStart(event, gesture);
    handlers.onMove(event, { ...gesture, dx: 30 }); handlers.onRelease();
    jest.advanceTimersByTime(400);
  });
  expect(onTap).not.toHaveBeenCalled();
  act(() => tree!.unmount());
  jest.useRealTimers();
});
