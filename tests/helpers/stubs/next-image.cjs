/* eslint-disable @typescript-eslint/no-require-imports */
// `next/image` stub: renders a plain <img>, resolving static imports to their
// src so tests can check alt text, sizes and which asset was referenced.
const React = require("react");

function Image(props) {
  const { src, alt, width, height, priority: _priority, placeholder: _placeholder, loader: _loader, unoptimized: _unoptimized, ...rest } = props;
  const resolved = typeof src === "string" ? src : src && src.src;
  return React.createElement("img", { src: resolved, alt: alt ?? "", width, height, ...rest });
}

module.exports = Image;
module.exports.default = Image;
module.exports.getImageProps = () => {
  throw new Error("getImageProps is not available in tests.");
};
module.exports.__esModule = true;
