const parsePath = (path) => {
	if(Array.isArray(path)) return path;
	
	const keys = [];
	const regex = /[^.[\]]+/g;
	let match;
	
	while((match = regex.exec(path)) !== null) {
		const key = match[0];
		keys.push(/^\d+$/.test(key) ? Number(key) : key); // Numeric -> number for array indexing
	}
	return keys;
}

const set = (obj, path, value) => {
	const keys = parsePath(path);
	
	const recurse = (current, index) => {
		// Base case: we've reached the target depth - return the new value
		if(index === keys.length) return value;
		
		const key = keys[index];
		const nextKey = keys[index + 1];
		
		// Determine what the child should be if it doesn't exist
		const child = current != null && current[key] !== undefined ? current[key] : typeof nextKey === 'number' ? [] : {};
		const updated = recurse(child, index + 1);
		
		// Clone current level with the updated child
		if(Array.isArray(current)) {
			const clone = [...current];
			clone[key] = updated;
			return clone;
		}
		
		return { ...current || {}, [key]: updated };
	};
	
	return recurse(obj, 0);
}

const unset = (obj, path) => {
	const keys = parsePath(path);
	
	const recurse = (current, index) => {
		if(current == null) return current;
		
		const key = keys[index];
		
		// Last key: remove the property
		if(index === keys.length - 1) {
			if(Array.isArray(current)) {
				return current.filter((_, i) => i !== key);
			}
			const { [key]: _, ...rest } = current;
			return rest;
		}
		
		// Not the last key: recurse and clone the current level
		const child = current[key];
		if(child === null) return current; // path doesn't exist, return unchanged
		
		const updatedChild = recurse(child, index + 1);
		
		// If child didn't change, return current to preserve reference identity
		if(updatedChild === child) return current;
		
		if(Array.isArray(current)) {
			const clone = [...current];
			clone[key] = updatedChild;
			return clone;
		}
		
		return { ...current, [key]: updatedChild };
	};
	
	return recurse(obj, 0);
}

const has = (obj, path) => {
	const keys = parsePath(path);
	let current = obj;
	
	for(const key of keys) {
		if(current == null || typeof current !== 'object') return false;
		
		// Use 'in' for objects, index check for arrays
		if(Array.isArray(current)) {
			if(typeof key !== 'number' || key < 0 || key >= current.length) return false;
		} else {
			if (!Object.prototype.hasOwnProperty.call(current, key)) return false;
		}
		
		current = current[key];
	}
	
	return true;
}

const flatten = (obj, prefix = '', result = {}) => {
	if(obj === null || typeof obj !== 'object') {
		result[prefix] = obj;
		return result;
	}
	
	if(Array.isArray(obj)) {
		if(obj.length === 0) {
			result[prefix] = [];
			return result;
		}
		
		obj.forEach((item, index) => {
			flatten(item, prefix ? `${prefix}[${index}]` : `[${index}]`, result)
		});
		
		return result;
	}
	
	const keys = Object.keys(obj);
	if(keys.length === 0) {
		result[prefix] = {};
		return result;
	}
	
	for(const key of keys) {
		flatten(obj[key], prefix ? `${prefix}.${key}`: key, result);
	}
	
	return result;
}

// Mutable set for unflatten
const setMut = (obj, path, value) => {
	const keys = parsePath(path);
	let current = obj;
	
	for(let i = 0; i < keys.length - 1; i++) {
		const key = keys[i];
		const nextKey = keys[i + 1];
		
		if(current[key] == null) {
			current[key] = typeof nextKey === 'number' ? [] : {};
		}
		current = current[key];
	}
	
	current[keys[keys.length - 1]] = value;
	return obj;
}

const unflatten = (flat) => {
	const result = {};
	for(const [path, value] of Object.entries(flat)) {
		setMut(result, path, value);
	}
	
	return result;
}


// === compares REFERENCES, not contents
const a = {name: 'Alice', scores: [95, 87]};
const b = {name: 'Alice', scores: [95, 87]};
console.log(a === b);  // false — different objects
console.log(a.scores === b.scores);  // false — different arrays
console.log(JSON.stringify(a) === JSON.stringify(b)); //  true

// And it crashes on circular references
// const circ = {name: 'test'}
// circ.self = circ;
// console.log(JSON.stringify(circ)); // TypeError: Converting circular structure to JSON
// console.log(JSON.stringify({ d: new Date('2024-01-01') }));

// `JSON.stringify` comparison is a hack that works for trivial cases and silently produces 
// wrong results for everything else. You need structural comparison that operates on the actual object graph.


// ## 2. Deep Equality — Structural Comparison

const deepEqual = (a, b, visited = new WeakMap()) => {
	// Same reference or  same primitive value - equal
	if(Object.is(a, b)) return true;
	
	// if either is not an object (or is null), they're not equal
	// (we already handled the case where both are  the same primitive above)
	if(a === null || b === null) return false;
	if(typeof a !== 'object' || typeof b !== 'object') return false;
	
	// Circular reference detection
	if(visited.has(a)) return visited.get(a) === b;
	visited.set(a, b);
	
	// Type mismatch: array vs object, Date vs plain object, etc.
	const tagA = Object.prototype.toString.call(a);
	const tagB = Object.prototype.toString.call(b);
	if(tagA !== tagB) return false;
	
	// Date: compare timestamps
	if(a instanceof Date) return a.getTime() === b.getTime();
	
	// RegExp: compare source and flags
	if(a instanceof RegExp) return a.source === b.source && a.flags === b.flags;
	
	// Map: size must match, then every entry must match
	if(a instanceof Map) {
		if(a.size !== b.size) return false;
		for(const [key, val] of a) {
			if(!b.has(key) || !deepEqual(val, b.get(key), visited)) return false;
		}
		return true;
	}
	
	// Set: size must match, then every value must exists in the other
	// (note: this is O(n²) for Sets of objects - unavoidable without hashing)
	if(a instanceof Set) {
		if(a.size !== b.size) return false;
		for(const val of a) {
			let found = false;
			for(const other of b) {
				if(deepEqual(val, other, visited)) { found = true; break; }
			}
			if(!found) return false;
		}
		return true;
	}
	
	// ArrayBuffer: byte-by-byte comparison
	if(a instanceof ArrayBuffer) {
		if(a.byteLength !== b.byteLength) return false;
		const viewA = new Uint8Array(a);
		const viewB = new Uint8Array(b);
		for(let i = 0; i < viewA.length; i++) {
			if(viewA[i] !== viewB[i]) return false;
		}
		return true;
	}
	
	// Arrays and plain objects: compare own keys
	const keysA = Reflect.ownKeys(a);
	const keysB = Reflect.ownKeys(b);
	
	if(keysA.length !== keysB.length) return false;
	
	// Every key in A must exist in B with a deeply-equal value
	for(const key of keysA) {
		if(!Object.prototype.hasOwnProperty.call(b, key)) return false;
		if(!deepEqual(a[key], b[key])) return false;
	}
	
	return true;
}


// Why `Object.is` Instead of `===`
console.log("NaN === NaN =",NaN === NaN);
console.log("Object.is(NaN, NaN) =",Object.is(NaN, NaN));


console.log("-0 === +0 =",-0 === +0); // true (they're different values in IEEE 754)
console.log("Object.is(-0, +0) =",Object.is(-0, +0)); // false


// Why `Reflect.ownKeys` Instead of `Object.keys`
const obj = { visible: 1, [Symbol('id')]: 2 };
Object.defineProperty(obj, 'hidden', { value: 3, enumerable: false });

console.log("Object.keys(obj)=",Object.keys(obj));        // ['visible'] — misses symbol and non-enumerable
console.log("Reflect.ownKeys(obj)=",Reflect.ownKeys(obj));    // ['visible', 'hidden', Symbol(id)] — complete


// Basics
console.log("42, 42=",deepEqual(42, 42));  // true                 
console.log("'hello', 'hello'=",deepEqual('hello', 'hello'));    // true                          
console.log("null, null=",deepEqual(null, null));          // true                      
console.log("null, undefined=",deepEqual(null, undefined));          // false                   
console.log("NaN, NaN=",deepEqual(NaN, NaN));              // true          

console.log("{ a: 1, b: 2 }, { b: 2, a: 1 }=",deepEqual({ a: 1, b: 2 }, { b: 2, a: 1 }));          // true

console.log("Nested", deepEqual(
  { user: { name: 'Alice', scores: [1, 2, 3] } },
  { user: { name: 'Alice', scores: [1, 2, 3] } }
)) // true

deepEqual(
  { user: { name: 'Alice', scores: [1, 2, 3] } },
  { user: { name: 'Alice', scores: [1, 2, 4] } }
);                                                    // false

deepEqual(new Date('2024-01-01'), new Date('2024-01-01')); // true
deepEqual(new Date('2024-01-01'), new Date('2024-01-02')); // false

// Maps and Sets
deepEqual(
  new Map([['a', 1], ['b', 2]]),
  new Map([['b', 2], ['a', 1]])
); // true

deepEqual(new Set([1, 2, 3]), new Set([3, 2, 1]));    // true
deepEqual(new Set([1, 2]), new Set([1, 2, 3]));        // false

// Circular references
//const aa = { name: 'test' };
//aa.self = aa;
//const bb = { name: 'test' };
//bb.self = bb;
//deepEqual(aa, bb);                                      // true

// Type mismatches
deepEqual([], {});                                     // false
deepEqual(new Date(), {});                             // false
deepEqual(42, '42');                                   // false


// 3. Deep Diff — Producing Actionable Change Reports
const deepDiff = (original, modified, path = '') => {
	const changes = [];
	
	// Same references or same primitives - no diff
	if(Object.is(original, modified)) return changes;
	
	// Handle null, type mismatches, or primitive differences
	if(
		original == null ||
		typeof original !== typeof modified || 
		typeof original !== 'object' ||
		Array.isArray(original) !== Array.isArray(modified)
	) {
		changes.push({
			path: path || '(root)',
			type: 'changed',
			oldValue: original,
			newValue: modified,
		});
		return changes;
	}
	
	// Special types: compare by value, not structure
	if(original instanceof Date || modified instanceof Date) {
		if(!(original instanceof Date) || !(modified instanceof Date) ||
		original.getTime() !== modified.getTime()) {
			changes.push({ path: path || '(root)', type: 'changed', oldValue: original, newValue: modified });
		}
		return changes;
	}
	
	if(original instanceof RegExp || modified instanceof RegExp) {
		if(!(original instanceof RegExp) || !(modified instanceof RegExp) ||
		original.source !== modified.source || original.flags !== modified.flags) {
			changes.push({ path: path || '(root)', type: 'changed', oldValue: original, newValue: modified });
		}
		return changes;
	}
	
	// Arrays: diff by index
	if(Array.isArray(original)) {
		const maxLen = Math.max(original.length, modified.length);
		for(let i = 0; i < maxLen; i++) {
			const childPath = path ? `${path}[${i}]` : `[${i}]`;
			if(i >= original.length) {
				changes.push({ path: childPath, type: 'added', newValue: modified[i] });
			} else if(i >= modified.length) {
				changes.push({ path: childPath, type: 'removed', oldValue: original[i] });
			} else {
				changes.push(...deepDiff(original[i], modified[i], childPath));
			}
		}
		return changes;
	}
	
	// Objects: diff by key
	const allKeys = new Set([...Object.keys(original), ...Object.keys(modified)]);
	
	for(const key of allKeys) {
		const childPath = path ? `${path}.${key}`: key;
		
		if(!(key in original)) {
			changes.push({ path: childPath, type: 'added', newValue: modified[key] });
		} else if (!(key in modified)) {
			changes.push({ path: childPath, type: 'removed', oldValue: original[key] });
		} else {
			changes.push(...deepDiff(original[key], modified[key], childPath));
		}
	}
	
	return changes;
}

const before = {
  user: {
    name: 'Alice',
    age: 30,
    email: 'alice@test.com',
    tags: ['admin', 'editor'],
  },
  settings: { theme: 'dark', lang: 'en' },
};

const after = {
  user: {
    name: 'Alice',
    age: 31,
    role: 'senior',
    tags: ['admin', 'editor', 'reviewer'],
  },
  settings: { theme: 'light', lang: 'en' },
};

console.log(deepDiff(before, after))

// [
//   { path: 'user.age',     type: 'changed', oldValue: 30,               newValue: 31 },
//   { path: 'user.email',   type: 'removed', oldValue: 'alice@test.com' },
//   { path: 'user.role',    type: 'added',   newValue: 'senior' },
//   { path: 'user.tags[2]', type: 'added',   newValue: 'reviewer' },
//   { path: 'settings.theme', type: 'changed', oldValue: 'dark',         newValue: 'light' },
// ]


// ## 4. Applying Diffs — Patch and Revert
const applyDiff = (obj, changes) => {
	let result = obj;
	
	for(const change of changes) {
		switch (change.type) {
			case 'changed':
			case 'added':
				result = set(result, change.path, change.newValue);
				break;
			case 'removed':
				result = unset(result, change.path);
				break;
		}
	}
	
	return result;
}

const revertDiff = (obj, changes) => {
	let result = obj;
	
	// Apply in reverse order to handle index shifts correctly
	for(const change of [...changes].reverse()) {
		switch(change.type) {
			case 'changed':
				result = set(result, change.path, change.oldValue);
				break;
			case 'added':
				result = unset(result, change.path);
				break;
			case 'removed':
				result = set(result, change.path, change.oldValue);
				break;
		}
	}
	
	return result;
}


const changes = deepDiff(before, after);

// Apply: before → after
const patched = applyDiff(before, changes);
console.log("deepEqual(patched, after)=",deepEqual(patched, after)); // true

// Revert: after → before
const reverted = revertDiff(after, changes);
console.log("deepEqual(reverted, before)=",deepEqual(reverted, before)); // true

// 5. Shallow Equality — Fast Path for React Memoization

const shallowEqual = (a, b) => {
	if(Object.is(a, b)) return true;
	if(typeof a !== 'object' || typeof b !== 'object') return false;
	if(a === null || b === null) return false;
	
	const keysA = Object.keys(a);
	const keysB = Object.keys(b);
	
	if(keysA.length !== keysB.length) return false;
	
	for(const key of keysA) {
		if(!Object.prototype.hasOwnProperty.call(b, key)) return false;
		if(!Object.is(a[key], b[key])) return false; // references check, not deep
	}
	
	return true;
}

// const prev = { user: userRef, posts: postsRef, count: 5 };
// const next = { user: userRef, posts: postsRef, count: 5 };

// shallowEqual(prev, next); // true — same references at every key

// But if any nested reference changes (even if content is identical):
// const next2 = { user: { ...userRef }, posts: postsRef, count: 5 };
// shallowEqual(prev, next2); // false — user is a new object

// This is WHY structural sharing matters in state management:
// Only create new objects on the changed path
// Everything else keeps its reference → shallowEqual returns true → skip re-render

const deepEqualExcept = (a, b, ignorePaths = new Set()) => {
  const filteredDiff = deepDiff(a, b).filter(
    (change) => !ignorePaths.has(change.path) &&
                ![...ignorePaths].some((p) => change.path.startsWith(p + '.'))
  );
  return filteredDiff.length === 0;
};

const prev = { user: { name: 'Alice', updatedAt: '2024-01-01' }, version: 1 };
const next = { user: { name: 'Alice', updatedAt: '2024-06-15' }, version: 2 };

// Standard comparison: not equal
deepEqual(prev, next); // false

// Ignoring volatile fields: equal
deepEqualExcept(prev, next, new Set(['user.updatedAt', 'version'])); // true

// 7. Performance — When Comparison Gets Expensive

// Short-circuit strategies for large objects:

// 1. Reference check first (free)
// if (a === b) return true;

// 2. Length/size check (cheap)
// if (Object.keys(a).length !== Object.keys(b).length) return false;

// 3. Hash comparison for repeated checks on the same objects
const hashCache = new WeakMap();

const getHash = (obj) => {
  if (hashCache.has(obj)) return hashCache.get(obj);
  // Simple hash: JSON of sorted keys + types
  // NOT for cryptographic use — just for fast inequality detection
  const hash = JSON.stringify(
    Object.keys(obj).sort().map((k) => `${k}:${typeof obj[k]}`)
  );
  hashCache.set(obj, hash);
  return hash;
};

const fastNotEqual = (a, b) => getHash(a) !== getHash(b);
// If hashes differ → definitely not equal (skip deep comparison)
// If hashes match → might be equal (proceed with deep comparison)