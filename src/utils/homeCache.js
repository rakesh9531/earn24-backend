/**
 * Lightweight in-memory TTL cache for Home Screen payload (`getHomeScreenData`),
 * keyed by normalized pincode (`'ALL'` or 6-digit pincode) with in-flight
 * request deduplication and explicit invalidation hooks.
 */

const HOME_CACHE_TTL_MS = 45 * 1000;
const cacheStore = new Map();
const inFlightStore = new Map();

function normalizeCacheKey(pincode) {
  const clean = pincode ? String(pincode).trim() : '';
  if (!clean || clean === 'ALL' || clean === 'null' || clean === 'undefined') {
    return 'ALL';
  }
  return clean;
}

async function getOrBuildHomeCache(pincode, builderFn, ttlMs = HOME_CACHE_TTL_MS) {
  const key = normalizeCacheKey(pincode);
  const now = Date.now();
  const cached = cacheStore.get(key);

  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  if (inFlightStore.has(key)) {
    return inFlightStore.get(key);
  }

  const promise = (async () => {
    try {
      const data = await builderFn();
      cacheStore.set(key, { data, expiresAt: Date.now() + ttlMs });
      return data;
    } finally {
      inFlightStore.delete(key);
    }
  })();

  inFlightStore.set(key, promise);
  return promise;
}

function invalidateHomeCache() {
  cacheStore.clear();
}

module.exports = {
  getOrBuildHomeCache,
  invalidateHomeCache,
};
