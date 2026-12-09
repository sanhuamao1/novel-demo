const preset = require('@react-native/jest-preset');

module.exports = {
  preset: '@react-native/jest-preset',
  transform: {
    ...preset.transform,
    '\\.md$': require.resolve('./scripts/md-jest-transformer.js'),
  },
};
