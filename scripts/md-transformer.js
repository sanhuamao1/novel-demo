/**
 * Metro transformer that lets `.md` files be imported as raw text strings.
 *
 * A `.md` file is wrapped as `module.exports = "<source>"` and then handed to
 * the stock React Native Babel transformer (with a `.js` filename so it parses
 * as ordinary JS). Every other file passes straight through.
 */

const upstreamTransformer = require('@react-native/metro-babel-transformer');
const { toJsModule } = require('./mdToModule');

module.exports = {
  transform({ src, filename, options, plugins }) {
    if (filename.endsWith('.md')) {
      return upstreamTransformer.transform({
        src: toJsModule(src),
        filename: filename.replace(/\.md$/, '.js'),
        options,
        plugins,
      });
    }
    return upstreamTransformer.transform({ src, filename, options, plugins });
  },
  getCacheKey(...args) {
    return upstreamTransformer.getCacheKey ? upstreamTransformer.getCacheKey(...args) : undefined;
  },
};
