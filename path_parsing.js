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
 
// parsePath('user.profile.name'); 			// [ 'user', 'profile', 'name' ]
// parsePath('user[0].name');     			// [ 'user', 0, 'name' ]
// parsePath('data.items[2].tags[0]');		// [ 'data', 'items', 2, 'tags', 0 ]


// Get - Safe Deep Property Access
const get = (obj, path, defaultValue = undefined) => {
	// Accept both 'a.b.c' strings and ['a', 'b', 'c'] arrays
	const keys = Array.isArray(path) ? path : parsePath(path);
	let current = obj;
	
	for(const key of keys) {
		if(current == null) return defaultValue;
		current = current[key];
	}
	
	return current === undefined ? defaultValue : current;
}

// const state = {
//   user: {
//     profile: { name: 'Alice', age: 30 },
//     settings: { theme: 'dark', notifications: { email: true, sms: false } },
//   },
//   posts: [
//     { id: 1, title: 'First', tags: ['js', 'react'] },
    // { id: 2, title: 'Second', tags: ['css'] },
  // ],
// };

// get(state, 'user.profile.name');                    // 'Alice'
// get(state, 'user.settings.notifications.email');      // true
// get(state, 'posts[0].tags[1]');                     // 'react'
// get(state, 'posts[1].title');                       // 'Second'

// Missing paths return defaultValue
// get(state, 'user.profile.email');                   // undefined
// get(state, 'user.profile.email', 'N/A');            // 'N/A'
// get(state, 'user.address.street', 'unknown');       // 'unknown' (address is undefined)
// get(state, 'posts[5].title', 'No post');            // 'No post' (index out of bounds)

// null in the chain returns defaultValue  
// get({ a: { b: null } }, 'a.b.c', 'fallback');      // 'fallback'

// const city = user?.profile?.address?.city ?? 'Unknown';

// use get() when the path is dynamic (comes from config, form fields, etc.)
// const fieldName = 'user.profile.address.city';
// const value = get(formState, fieldName, '');

// use get() in generic table renderers
// const columns = [
// 	{key: 'user.name', label: 'Name'},
// 	{key: 'user.role', label: 'Role'},
// 	{key: 'stats.logins', label: 'Logins'},
// ];

// const mapColumns = columns.map(col => ({...col, value: get(row, col.key, '-')}))
// console.log(mapColumns);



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


// Finding What Changed Between Two Objects
const diff = (left, right, path = '') => {
	const changes = [];
	
	// Same references or same primitive - no diff
	if(left === right) return changes;
	
	// Type mismatch or one is null/undefined
	if(left == null || right == null || typeof left !== typeof right || typeof left !== 'object') {
		changes.push({ path: path || '(root)', type: 'changed', from: left, to: right });
		return changes;
	}
	
	// Both are objects: compare keys
	const allKeys = new Set([...Object.keys(left), ...Object.keys(right)]);
	
	for(const key of allKeys) {
		const childPath = path ? `${path}.${key}` : key;
		
		if(!(key in left)) {
			changes.push({ path: childPath, type: 'added', value: right[key] });
		} else if(!(key in right)) {
			changes.push({ path: childPath, type: 'removed', value: left[key] });
		} else {
			changes.push(...diff(left[key], right[key], childPath));
		}
	}
	
	return changes;
}

const state = {
  user: { name: 'Alice', age: 30, temp: 'delete-me', preferences: {theme: 'dark'}, 
  profile: {
	  name: 'Mak',
	  email: 'asd@gmail.com'
  } },
  posts: [
    { id: 1, title: 'First', draft: true },
    { id: 2, title: 'Second' },
  ],
};



const next = set(state, 'user.preferences.theme', 'light');


// New objects on the changed path:
console.log(next !== state); // true
console.log(next.user !== state.user); // true
console.log(next.user.preferences !== state.user.preferences); // true


// Shared references for unchanged path:
console.log(next.posts === state.posts);
console.log(next.user.name === state.user.name);

// Original is untouched:
console.log(state.user.preferences.theme); // dark
console.log(next.user.preferences.theme); // light


const empty = {};
const filled = set(empty, 'a.b.c', 42);
// { a: { b: { c: 42 } } }


// Numeric keys create arrays
const withArray = set(empty, 'users[0].name', 'Alice');
// { users: [{ name: 'Alice' }] }

// Mixed paths
const complex = set({}, 'data.items[0].tags[0]', 'javascript');
// { data: { items: [{ tags: ['javascript'] }] } }

// Remove a nested property
const noTemp = unset(state, 'user.temp');
console.log(noTemp.user); // { name: 'Alice', age: 30 } — temp gone
console.log(state.user.temp); // 'delete-me' — original untouched

// Remove an object property inside an array element
const noDraft = unset(state, 'posts[0].draft');
console.log(noDraft.posts[0]); // { id: 1, title: 'First' } — draft gone

// Remove an array element (filters it out)
const noSecond = unset(state, 'posts[1]');
console.log(noSecond.posts); // [{ id: 1, title: 'First', draft: true }]

// Path doesn't exist — returns same reference (no unnecessary cloning)
const unchanged = unset(state, 'user.nonexistent.deep');
console.log(unchanged === state); // true — same reference, no work done


console.log(has(state, 'user.profile.name'));     // true
console.log(has(state, 'user.profile.email'));    // false
console.log(has(state, 'posts[0].title'));        // true
console.log(has(state, 'posts[5].title'));        // false


console.log(flatten({
  user: { name: 'Alice', tags: ['admin', 'editor'] },
  settings: { theme: 'dark' },
}))

console.log(unflatten({
  'user.name': 'Alice',
  'user.tags[0]': 'admin',
  'user.tags[1]': 'editor',
  'settings.theme': 'dark',
}))

// {
//   user: { name: 'Alice', tags: ['admin', 'editor'] },
//   settings: { theme: 'dark' },
// }

// React Hook Form register paths map directly to nested state
const formFields = {
  'billing.name': 'Alice Johnson',
  'billing.address.street': '123 Main St',
  'billing.address.city': 'Portland',
  'billing.address.zip': '97201',
  'items[0].name': 'Widget',
  'items[0].quantity': 3,
  'items[1].name': 'Gadget',
  'items[1].quantity': 1,
};

const orderData = unflatten(formFields);
console.log(orderData);
// {
//   billing: {
//     name: 'Alice Johnson',
//     address: { street: '123 Main St', city: 'Portland', zip: '97201' },
//   },
//   items: [
//     { name: 'Widget', quantity: 3 },
//     { name: 'Gadget', quantity: 1 },
//   ],
// }


const prev = { user: { name: 'Alice', age: 30, role: 'admin' }, version: 1 };
const next1 = { user: { name: 'Alice', age: 31, title: 'Sr. Eng' }, version: 2 };
console.log(diff(prev, next1));
// [
//   { path: 'user.age', type: 'changed', from: 30, to: 31 },
//   { path: 'user.role', type: 'removed', value: 'admin' },
//   { path: 'user.title', type: 'added', value: 'Sr. Eng' },
//   { path: 'version', type: 'changed', from: 1, to: 2 },
// ]


const Path = {
	parse: parsePath,
	get, 
	set, 
	unset, 
	has, 
	flatten, 
	unflatten, 
	diff,
};

// Form field management
const form = Path.set({}, 'user.address.city', 'Portland');

const city = Path.get(form, 'user.address.city'); // Portland

const flat = Path.flatten(form); // { 'user.address.city': 'Portland' }
const restored = Path.unflatten(flat); // { user: { address: { city: 'Portland' } } }

// State management
const nextState = Path.diff(currentState, action.path, action.value);
const changes = Path.diff(prevState, nextState);
const cleanState = Path.diff(nextState, 'user._tempFlag');
