import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
require.extensions[".png"] = (module) => {
  module.exports = { src: "/test-blog-image.png", width: 1600, height: 1000 };
};
