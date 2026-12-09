/**
 * Jest transformer that mirrors `scripts/md-transformer.js`: a `.md` file
 * becomes `module.exports = "<source>"` so tests can import skeletons as raw
 * text the same way the Metro bundle does.
 */

const { toJsModule } = require('./mdToModule');

module.exports = {
  process(src) {
    return { code: toJsModule(src) };
  },
};
