/* eslint-disable @typescript-eslint/no-require-imports */
const { state } = require("./auth-state.cjs");
module.exports = {
  state,
  requireAuth: async () => {
    if (!state.user) throw new Error("redirect:/admin");
    return { user: state.user };
  },
  getCurrentSession: async () => (state.user ? { user: state.user } : null),
};
