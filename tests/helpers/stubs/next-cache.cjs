/* eslint-disable @typescript-eslint/no-require-imports */
const log = require("./revalidate-log.cjs");
module.exports = {
  revalidateLog: log,
  revalidatePath(path) {
    log.push(path);
  },
  cache(fn) {
    return fn;
  },
};
