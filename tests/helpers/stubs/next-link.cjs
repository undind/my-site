/* eslint-disable @typescript-eslint/no-require-imports */
// `next/link` stub: a plain anchor that drops router-only props so rendered
// markup shows the exact href a reader would navigate to.
const React = require("react");

function Link({ href, children, replace: _replace, prefetch: _prefetch, scroll: _scroll, onNavigate: _onNavigate, ...rest }) {
  return React.createElement("a", { href, ...rest }, children);
}

module.exports = Link;
module.exports.default = Link;
module.exports.__esModule = true;
