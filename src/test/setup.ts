jest.mock('expo-crypto', () => ({
  randomUUID: () => require('node:crypto').randomUUID(),
}));
// React Native supplies these globals on device; the Jest environment does not.
global.requestIdleCallback = (callback) => Number(setTimeout(() => {
  callback({ didTimeout: false, timeRemaining: () => 50 });
}, 0));
global.cancelIdleCallback = (handle) => clearTimeout(handle);

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});
