/** Wrap raw text as a CommonJS string module (shared by Metro + Jest). */
function toJsModule(src) {
  return `module.exports = ${JSON.stringify(src)};`;
}

module.exports = { toJsModule };
