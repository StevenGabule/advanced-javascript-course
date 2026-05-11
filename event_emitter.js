// The Core — A Minimal Correct Emitter
class EventEmitter {
	#listeners = new Map();
	#maxListeners;

	contructor({maxListeners = 100} = {}) {
		this.#maxListeners = maxListeners;
	}

	on(event, handler, options = {}) {
		const listeners = this.#getListeners(event);

		if(listeners.size >= this.#maxListeners) {
			console.warn(`[EventEmitter] "${event}" has ${listeners.size} listeners. Possible memory leak.`);
		}

		const entry = {
			handler,
			once: options.once ?? false,
			priority: options.priority ?? 0,
			label: options.label,
		};

		listeners.add(entry);

		// Return unsubscribe function (React useEffect pattern)
		const unsubscribe = () => listeners.delete(entry);

		// AbortController integration
		if(options.signal) {
			if(options.signal.aborted) {
				listeners.delete(entry);
				return () => {};
			}
			options.signal.addEventListener('abort', unsubscribe, {once: true});
		}
		return unsubscribe;
	}

	once(event, handler, options = {}) {
		return this.on(event, handler, { ...options, once: true });
	}

	off(event, handler) {
		if(!handler) {
			// remove all listeners for this event
			this.#listeners.delete(event);
			return;
		}

		const listeners = this.#listeners.get(event);
		if(!listeners) return;

		for(const entry of listeners) {
			if(entry.handler === handler) {
				listeners.delete(entry);
				return;
			}
		}
	}

	emit(event, payload) {
		const listeners = this.#listeners.get(event);
		if(!listeners || listeners.size === 0) return false;

		// Sort by priority (higher first), execute in order
		const sorted = [...listeners].sort((a, b) => b.priority - a.priority);

		for(const entry of sorted) {
			if(entry.once) listeners.delete(entry);

			try {
				entry.handler(payload);
			} catch (err) {
				console.error(`[EventEmitter] Error in "${event}" handler: `, err);
			}
		}

		return true;
	}

	listenerCount(event) {
		return this.#listeners.get(event)?.size ?? 0;
	}

	eventNames() {
		return [...this.#listeners.keys()].filter((key) => this.#listeners.get(key).size > 0);
	}

	removeAllListeners() {
		this.#listeners.clear();
	}

	#getListeners(event) {
		if(!this.#listeners.has(event)) {
			this.#listeners.set(event, new Set());
		}

		return this.#listeners.get(event);
	}
}

// Async Emit — Sequential and Parallel


// Parallel: all handlers start immediately, wait for all to finish
async emitParallel(event, payload) {
	const listeners = this.#listeners.get(event);
	if(!listeners || listeners.size === 0) return false;

	const sorted = [...listeners].sort((a, b) => b.priority - a.priority);
	const toRemove = sorted.filter((e) => e.once);
	toRemove.forEach(e => listeners.delete(e));

	await Promise.all(
		sorted.map(async (entry) => {
			try {
				await entry.handler(payload)
			} catch (err) {
				console.error(`[EventEmitter] Async error in "${event}":`, err);
			}
		})
	)

	return true;
}


// Sequential: each handler completes before next starts (preserves order)
async emitSequential(event, payload) {
	const listeners = this.#listeners.get(event);
}
