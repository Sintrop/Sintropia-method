/**
 * React Native installs `fetch` as a lazy accessor whose setter redefines the
 * property on the global object, whatever `this` the write came from. web3
 * bundles cross-fetch, which writes `this.fetch = false` on an object that
 * inherits from the global; while the accessor is still lazy, that write lands
 * on the global itself and every later fetch call fails. As a plain value, the
 * write stays on cross-fetch's own object. It is defined explicitly because
 * the release bundle drops a statement that only reads the property.
 */
Object.defineProperty(global, 'fetch', {
  value: global.fetch,
  configurable: true,
  enumerable: true,
  writable: true,
});

export {};
