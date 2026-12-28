/** In-memory stand-in: the real one is native code that Jest cannot load. */
const kept = new Map();

module.exports = {
  __esModule: true,
  default: {
    getItem: async (key) => kept.get(key) ?? null,
    setItem: async (key, value) => void kept.set(key, value),
    removeItem: async (key) => void kept.delete(key),
    multiGet: async (keys) => keys.map((key) => [key, kept.get(key) ?? null]),
    multiSet: async (pairs) => pairs.forEach(([key, value]) => kept.set(key, value)),
    clear: async () => kept.clear(),
  },
};
