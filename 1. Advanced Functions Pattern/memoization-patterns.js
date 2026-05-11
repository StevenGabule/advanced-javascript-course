// const memoization = (fn) => {
//   const cache = {};
//   return (...args) => {
//     const key = JSON.stringify(args);
//     if (key in cache) return cache[key];
//     cache[key] = fn(...args);
//     return cache[key];
//   };
// };

const memoization = (fn, keyResolver) => {
  const cache = new Map(); // Map > object: support any key type

  return (...args) => {
    const key = keyResolver ? keyResolver(...args) : args[0];
    if (cache.has(key)) return cache.get(key);

    const result = fn(...args);
    cache.set(key, result);

    return result;
  };
};

const square = memoization((n) => {
  console.log("computer...");
  return n * n;
});

// console.log(square(4));
// console.log(square(4));

// Bounded Cache with LRU Eviction
const memoizeLRU = (fn, { maxSize = 100, keyResolver } = {}) => {
  const cache = new Map();

  return (...args) => {
    const key = keyResolver ? keyResolver(...args) : args[0];

    if (cache.has(key)) {
      const value = cache.get(key);
      // Move to end (most recently used)
      cache.delete(key);
      cache.set(key, value);
      return value;
    }

    const result = fn(...args);

    // Evict oldest if at capacity
    if (cache.size >= maxSize) {
      // Map.keys().next() gives the oldest entry (insertion order)
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }

    cache.set(key, result);
    return result;
  };
};

const cachedLookup = memoizeLRU(expensiveLookup, { maxSize: 20 });

// TTL (Time-Based Expiration)
const memoizeTTL = (
  fn,
  { maxAge = 60000, maxSize = 100, keyResolver } = {},
) => {
  const cache = new Map();

  const isExpired = (entry) => Date.now() - entry.timestamp > maxAge;

  return (...args) => {
    const key = keyResolver ? keyResolver(...args) : args[0];

    if (cache.has(key)) {
      const entry = cache.get(key);

      if (!isExpired(entry)) {
        // Refresh position for LRU
        cache.delete(key);
        cache.set(key, entry);
        return entry.value;
      }

      // Expired - remove it!
      cache.delete(key);
    }

    const value = fn(...args);
    const entry = { value, timestamp: Date.now() };

    if (cache.size >= maxSize) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }

    cache.set(key, entry);
    return value;
  };
};

// Cache API calls for 5 minutes, keep max 200 entries
const cacheFetch = memoizeTTL(
  (endpoint) => fetch(endpoint).then((r) => r.json()),
  { maxAge: 5 * 60 * 1000, maxSize: 200 },
);

// The Async Trap — Thundering Herd
// Here's a bug that burns teams in production. Consider this:
// const cachedFetch = memoize(async (id) => {
//   const res = await fetch(`/api/users/${id}`);
//   return res.json();
// });

// // 10 components mount simultaneously, all calling:
// cachedFetch(42);
// cachedFetch(42);
// cachedFetch(42);

const memoizeAsync = (fn, { maxSize = 100, keyResolver } = {}) => {
  const cache = new Map();

  return (...args) => {
    const key = keyResolver ? keyResolver(...args) : args[0];
    if (cache.has(key)) return cache.get(key);

    // Cache the promise, not the result
    const promise = fn(...args).catch((err) => {
      // On failure, evict so the next call retries
      cache.delete(key);
      throw err;
    });

    if (cache.size >= maxSize) {
      const oldest = cache.keys().next().value;
      cache.delete(oldest);
    }

    cache.set(key, promise);
    return promise;
  };
};

const cachedFetch = memoizeAsync((id) =>
  fetch(`/api/users/${id}`).then((r) => r.json()),
);

// Now all 10 calls share ONE promise
const p1 = cachedFetch(42);
const p2 = cachedFetch(42);
p1 === p2; // true — same Promise object
