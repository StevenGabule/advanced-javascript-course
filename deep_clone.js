// const original = {
//   user: { name: "John", scores: [12, 13, 24] },
//   metadata: { created: new Date("2026-03-21") },
// };

// // const shallow = { ...original };
// const shallow = JSON.parse(JSON.stringify(original));

// shallow.user.name = "Bob";
// console.log(original.user.name); // John
// console.log(shallow.user.name); // Bob

// const original = {
//   name: "John",
//   created: new Date("2026-03-21"),
//   tags: new Map([
//     ["role", "admin"],
//     ["level", "senior"],
//   ]),
//   permissions: new Set(["read", "write", "delete"]),
//   pattern: /^user-\d+$/gi,
//   scores: [92, 55, 66],
//   nested: { deep: { value: 23 } },
// };

// const clone = structuredClone(original);
// clone.nested.deep.value = 999;
// console.log(original.nested.deep.value); // 23
// console.log(clone.nested.deep.value); // 999

const deepCloned = (source, seen = new WeakMap()) => {
  if (source === null || typeof source != "object") return source;
  if (seen.has(source)) return seen.get(source); // circular reference

  if (source instanceof Date) return new Date(source.getTime());
  if (source instanceof RegExp) return new RegExp(source.source, source.flags);

  if (source instanceof Map) {
    const clone = new Map();
    seen.set(source, clone);
    source.forEach((v, k) =>
      clone.set(deepCloned(k, seen), deepCloned(v, seen)),
    );
    return clone;
  }

  if (source instanceof Set) {
    const clone = new Set();
    seen.set(source, clone);
    source.forEach((v) => clone.add(deepCloned(v, seen)));
    return clone;
  }

  if (source instanceof Error) {
    const clone = new source.constructor(source.message);
    clone.stack = source.stack;
    seen.set(source, clone);
    for (const key of Reflect.ownKeys(source)) {
      if (key !== "message" && key !== "stack")
        clone[key] = deepCloned(source[key], seen);
    }

    return clone;
  }

  if (ArrayBuffer.isView(source))
    return new source.constructor(source.buffer.slice(0));
  if (source instanceof ArrayBuffer) return source.slice(0);

  // Preserve prototype chain
  const clone = Array.isArray(source)
    ? []
    : Object.create(Object.getPrototypeOf(source));
  seen.set(source, clone);

  // Reflect.ownKeys: All own properties (string + symbol + non-enumerable)
  for (const key of Reflect.ownKeys(source)) {
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (desc.get || desc.set) {
      Object.defineProperty(clone, key, desc);
    } else {
      Object.defineProperty(clone, key, {
        ...desc,
        value: deepCloned(desc.value, seen),
      });
    }
  }

  return clone;
};

const original = {
  name: "John",
  created: new Date("2026-03-21"),
  tags: new Map([
    ["role", "admin"],
    ["level", "senior"],
  ]),
  permissions: new Set(["read", "write", "delete"]),
  pattern: /^user-\d+$/gi,
  scores: [92, 55, 66],
  nested: { deep: { value: 23 } },
};

const clone = deepCloned(original);
clone.nested.deep.value = 999;
console.log(original.nested.deep.value); // 23
console.log(clone.nested.deep.value); // 999
