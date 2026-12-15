/* eslint-disable @typescript-eslint/no-require-imports */
// Module that `@/lib/prisma` resolves to while tests/helpers/prisma-stubs.cjs
// is loaded. Exposes the recording fake from prisma-state.cjs.
const { state } = require("./prisma-state.cjs");

module.exports = { __esModule: true, prisma: state.prisma };
