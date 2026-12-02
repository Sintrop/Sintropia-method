/**
 * React Native installs `fetch` as a lazy accessor whose setter redefines the
 * property on the global object, whatever `this` the write came from. web3
 * bundles cross-fetch, which writes `this.fetch = false` on an object that
 * inherits from the global; while the accessor is still lazy, that write lands
 * on the global itself and every later fetch call fails. Reading it once turns
 * it into a plain value, so the write stays on cross-fetch's own object.
 */
// eslint-disable-next-line no-void
void global.fetch;

export {};
