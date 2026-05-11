// const reactive = (target, onChange) => {
// 	return new Proxy(target, {
// 		get(obj, key, receiver) {
// 			return Reflect.get(obj, key, receiver);
// 		},

// 		set(obj, key, value, receiver) {
// 			const oldValue = Reflect.get(obj, key, receiver);
// 			if (Object.is(oldValue, value)) return true; // no change

// 			const result = Reflect.set(obj, key, value, receiver);
// 			if (result) {
// 				onChange({ type: 'set', key, oldValue, newValue: value });
// 			}

// 			return result;
// 		},

// 		deleteProperty(obj, key) {
// 			const existed = key in obj;
// 			const result = Reflect.deleteProperty(obj, key);
// 			if (existed && result) {
// 				onChange({ type: 'delete', key });
// 			}
// 			return result;
// 		}
// 	})
// }

// const state = reactive({ count: 0 }, (change) => {
// 	console.log(`${change.type}: ${change.key} ${change.oldValue} -> ${change.newValue}`);
// })

// state.count++; // set: count 0 -> 1
// state.count = 1; // no log -> object is 1 == 1 is true, skip redundant updates
// state.count = 2;


// *** Deep Reactivity — Wrapping Nested Objects Automatically
const reactiveMap = new WeakMap(); // cache: raw object -> object
const reactive = (target, onChange) => {
	// Already wrapper? Return cached proxy (prevents infinite wrapping)
	if (reactiveMap.has(target)) return reactiveMap.get(target);

	const proxy = new Proxy(target, {
		get(obj, key, receiver) {
			const value = Reflect.get(obj, key, receiver);

			track(obj, key); // record that activeEffect depends on this property

			if (value !== null && typeof value === 'object') {
				return reactive(value);
			}

			return value;
		},

		set(obj, key, value, receiver) {
			const oldValue = Reflect.get(obj, key, receiver);
			if (Object.is(oldValue, value)) return true;

			const result = Reflect.set(obj, key, value, receiver);
			if (result) trigger(obj, key); // notify all effects that depend on this property

			return result;
		},

		deleteProperty(obj, key) {
			const existed = key in obj;
			const result = Reflect.deleteProperty(obj, key);
			if (result && existed) onChange({ type: 'delete', key, target: obj });
			return result;
		}
	});

	reactiveMap.set(target, proxy);
	return proxy;
};

// const state = reactive({ user: { name: 'Alice', scores: [98, 93] } }, change => {
// 	console.log(`${change.type}: ${change.key}`);
// })

// state.user.name = 'Bob';		// "set: name" - nested set intercepted
// state.user.scores.push(91); // "set: 2" and "set: length" — array mutation intercepted

// *** Automatic Dependency Tracking — The `effect` System
// This is the core innovation of Vue 3, MobX, and SolidJS: **the system automatically discovers 
// which state properties a function reads, and re-runs that function when those properties change**.
let activeEffect = null;
const targetDeps = new WeakMap(); // target -> Map<key, Set<effect>>

const track = (target, key) => {
	if (!activeEffect) return; // no effect running - nothing to track

	let depsMap = targetDeps.get(target);
	if (!depsMap) {
		depsMap = new Map();
		targetDeps.set(target, depsMap);
	}

	let deps = depsMap.get(key);
	if (!deps) {
		deps = new Set();
		depsMap.set(key, deps);
	}

	deps.add(activeEffect);
	activeEffect.deps.add(deps); // reverse mapping for cleanup
};

// Modify trigger to support batching:
const trigger = (target, key) => {
	const effects = targetDeps.get(target)?.get(key);
	if (!effects) return;

	for (const eff of effects) {
		if (eff === activeEffect) continue;
		if (isBatching) {
			pendingEffects.add(eff); // defer
		} else {
			eff.run(); // immediate
		}
	}
}

const effect = (fn) => {
	const effectFn = {
		deps: new Set(),
		run() {
			// cleanup old dependencies (handles conditional reads)
			cleanup(effectFn);
			activeEffect = effectFn;
			try {
				fn(); // during execution, every reactive.get calls track()
			} finally {
				activeEffect = null;
			}
		}
	};

	effectFn.run(); // run immediately to collect initial dependencies
	return () => cleanup(effectFn);
}

const cleanup = (effectFn) => {
	for (const deps of effectFn.deps) {
		deps.delete(effectFn); // remove this effect from all dependency sets
	}
	effectFn.deps.clear();
}

// Putting it togther
// const state = reactive({ count: 0, showDouble: true });

// this effect auto-tracks its dependencies
// const dispose = effect(() => {
// 	if (state.showDouble) {
// 		console.log('Double:', state.count * 2); // Depends on count and showDouble
// 	} else {
// 		console.log('Count:', state.count); // depends on count and showDouble
// 	}
// });

// state.count = 5;
// "Double: 10" - effect re-runs automatically

// state.showDouble = false;
// "Count: 5" - effect re-runs, dependencies re-collected
// Now it no longer depends on the multiplication path

// state.count = 10;
// "Count: 10" - still tracks count

// dispose(); // stop tracking - effect never runs again
// state.count = 20;	// no output - disposed

// Computed Values — Derived State With Caching
const computed = (getter) => {
	let cachedValue;
	let dirty = true;

	const runner = {
		deps: new Set(),
		run() {
			cleanup(runner);
			activeEffect = runner;
			try {
				cachedValue = getter();
				dirty = false;
			} finally {
				activeEffect = null;
			}
		},

		// When a dependency changes, work dirty but don't recompute yet
		notify() {
			dirty = true;
		}
	};

	// Override run to use notify for lazy evaluation
	const computedRef = {
		get value() {
			if (dirty) {
				runner.run(); // recompute only when accessed AND dirty
			}

			// Track this computed as a dependency of the current effect
			if (activeEffect) {
				track(computedRef, 'value');
			}

			return cachedValue;
		}
	}

	// Initial dependency collection
	runner.run();

	return computedRef;
}

// const state0 = reactive({ firstName: 'Alice', lastName: 'Johnson', items: [10, 20, 30] });
// const fullname = computed(() => `${state0.firstName} ${state0.lastName}`);
// const total = computed(() => state0.items.reduce((sum, n) => sum + n, 0));
// console.log(fullname.value); // 'Alice Johnson' - computed once
// console.log(fullname.value); // 'Alice Johnson' - cached, no recomputation

// state0.firstName = 'Bob';
// console.log(fullname.value); // 'Bob Johnson' - dirty, recomputed
// console.log(total.value); // 60 - unchanged, still cached

// Computed values are **lazy**: they don't recompute when dependencies change — they mark
// themselves dirty and recompute only when `.value` is accessed. This prevents cascading recomputation in dependency chains.

// Batched Updates — Preventing Cascading Rerenders
let isBatching = false;
const pendingEffects = new Set();

const batchUpdates = (fn) => {
	isBatching = true;
	try {
		fn(); // All set during this call are deferred
	} finally {
		isBatching = false;
		// Now run all accumulated effects once
		const effects = new Set(pendingEffects);
		pendingEffects.clear();
		effects.forEach((e) => e.run());
	}
}

// const state = reactive({ x: 0, y: 0, z: 0 });
// effect(() => {
// 	console.log(`Position ${state.x}, ${state.y}, ${state.z}`);
// })

// Without batching: effect runs 3 times
// state.x = 1; // "Position: 1 0 0"
// state.y = 2; // "Position: 1 2 0"
// state.z = 3; // "Position: 1 2 3"

// With batching: effect runs with final values
batchUpdates(() => {
	state.x = 10;
	state.y = 20;
	state.z = 30;
});
// "Position: 10, 20, 30" - single render with all changes applied
/**
 This is React's `unstable_batchedUpdates`, Vue's `nextTick` grouping, and MobX's `action` — 
 all the same concept: collect mutations, deduplicate effects, run once.
 */

// `toRaw` and `readonly` — Escape Hatches
const rawMap = new WeakMap(); // proxy -> raw target

// Get the original unwrapped object (for performance-critcal paths)
const toRaw = (proxy) => rawMap.get(proxy) ?? proxy;

// Create a read-only reactive wrapper (for exposing state without mutation risk)
const readonly = (target) => {
	return new Proxy(target, {
		get(obj, key, receiver) {
			const value = Reflect.get(obj, key, receiver);
			track(obj, key);
			if (value !== null && typeof value === 'object') return readonly(value);
			return value;
		},
		set() {
			console.warn('Cannot mutate readonly state');
			return true; // return true to prevent TypeError in strict mode
		},
		deleteProperty() {
			console.warn('Cannot delete from readonly state');
			return true;
		}
	})
}

const generateLargeArray = (nums) => {
	return Array.from({ length: nums }, (_, i) => i * 10);
}

const state = reactive({ items: generateLargeArray(100000) });

// Hot loop: escape the proxy for direct access
const raw = toRaw(state);
let sum = 0;
for (let index = 0; index < raw.items.length; index++) {
	sum += raw.items[index];
}

// Expose state to child components without mutation risk
const publicState = readonly(state);
publicState.items.push(42); // warning: "Cannot mutate readonly state"






