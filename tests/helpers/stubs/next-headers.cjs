module.exports = {
  headers: async () => new Headers(),
  cookies: async () => ({ get: async () => undefined, set: () => {}, delete: () => {}, toString: () => "" }),
};
