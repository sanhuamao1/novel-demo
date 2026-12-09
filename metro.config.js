const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);

const config = {
  resolver: {
    sourceExts: [...defaultConfig.resolver.sourceExts, 'md'],
  },
  transformer: {
    babelTransformerPath: require.resolve('./scripts/md-transformer.js'),
  },
};

module.exports = mergeConfig(defaultConfig, config);
