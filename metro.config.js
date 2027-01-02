/* eslint-disable @typescript-eslint/no-var-requires */
const path = require('path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * The Sintropia method lives in packages/sintropia-method and is imported as
 * '@sintrop/sintropia-method'.
 *
 * @type {import('metro-config').MetroConfig}
 */
const config = mergeConfig(getDefaultConfig(__dirname), {
  resolver: {
    extraNodeModules: {
      '@sintrop/sintropia-method': path.resolve(__dirname, 'packages/sintropia-method'),
    },
  },
});

module.exports = config;
