async function* fetchPages(endpoint, pageSize = 100) {
	let page= 1;
	let hasMore = true;
	
	while(hasMore) {
		const res = await fetch(`${endpoint}?page=${page}&limit=${pageSize}`);
		if(!res.ok) throw new Error(`API error: ${res.status} on page ${page}`);
		
		const data = await res.json();
		
		for(const item of data.item) {
			yield item; 
		}
		
		hasMore = data.hasMore;
		page++;
	}
}

// Procesing items as they arrive - no waiting for all pages
for await (const user of fetch('/api/users')) {
	await processUser(user);
}

// Composable Async Pipeline — `map`, `filter`, `take`, `batch`
const AsyncIter = {
	// Transform each value (lazy - doesn't collect into array)
	async *map(source, fn) {
		let index = 0;
		for await(const item of source) {
			yield await fn(item, index++)
		}
	},
	
	// Keep values matching predicate (Lazy)
	async *filter(source, predicate) {
		let index = 0;
		for await (const item of source) {
			if(await predicate(item, index++)) yield item;
		}
	},
	
	// Take first N values then stop (lazy + early termination)
	async *take(source, n) {
		let count = 0;
		for await( const item of source) {
			yield item;
			if(++count >= n) return; // stop consuming source
		}
	},
	
	// Skip first N values (lazy)
	async *skip(source, n) {
		let count = 0;
		for await(const item of source) {
			if(count++ >= n) yield item;
		}
	},
	
	// Collect into chunks of size N (lazy - yields arrays)
	async *batch(source, size) {
		let chunk = [];
		for await (const item of source) {
			chunk.push(item);
			if(chunk.length >= size) {
				yield chunk;
				chunk = [];
			}
		}
		if(chunk.length > 0) yield chunk; // remaining items
	},
	
	// Flatten nested async iterables (lazy)
	async *flat(source) {
		for await(const item of source) {
			if(item[Symbol.asyncIterator] || item[Symbol.iterator]) {
				yield* item;
			} else {
				yield item;
			}
		}
	},
	
	// Side effect without transforming (lazy - for logging/metrics)
	async *tap(source, fn) {
		for await(const item of source) {
			await fn(item);
			yield item;
		}
	},
	
	// Terminal: reduce to single value (eager - consumes entire source)
	async reduce(source, fn, initial) {
		let acc = initial;
		for await(const item of source) {
			acc = await fn(acc, item);
		}
		
		return acc;
	},
	
	// Terminal: collect all into array (eager)
	async toArray(source) {
		const results = [];
		for await(const item of source) results.push(item);
		return results;
	},
	
	// Terminal: find first matching value (early termination)
	async find(source, predicate) {
		for await (const item of source) {
			if(await predicate(item)) return item;
		}
		return undefined;
	},
	
	// Terminal: check if any value matches (early termination)
	async some(source, predicate) {
		for await (const item of source) {
			if (await predicate(item))  return true;
		}
		
		return false;
	}
}


// Composing Pipelines

// Fetch all users -> keep active ones -> transform -> take first 20
const pipeline = AsyncIter.take(
	AsyncIter.map(
		AsyncIter.filter(
			fetchPages('/api/users'),
			(user) => user.status === 'active'
		),
		(user) => ({ id: user.id, name: user.name.toUpperCase(), email: user.email })
	),
	20
);

for await (const user of pipeline) {
	renderUserCard(user);
}
// Only fetches enough pages to produce 20 active users
// Remaining pages are NEVER requested
// ------------
// Because every operator is a generator (lazy), no intermediate arrays are created. Values flow through the 
// pipeline one at a time. `take(20)` stops the entire chain — including network requests — after 20 matching items.

// Fluent Wrapper (optional Ergonomics)

class AsyncStream {
	#source;
	constructor(source) {
		this.#source = source;
	}
	
	static from(source) { return new AsyncStream(source); }
	
	map(fn) { return new AsyncStream(AsyncIter.map(this.#source, fn)); }
	filter(fn) { return new AsyncStream(AsyncIter.filter(this.#source, fn)); }
	take(n) { return new AsyncStream(AsyncIter.take(this.#source, n)); }
	skip(n) { return new AsyncStream(AsyncIter.skip(this.#source, n)); }
	batch(n) { return new AsyncStream(AsyncIter.batch(this.#source, n)); }
	tap(fn) { return new AsyncStream(AsyncIter.tab(this.#source, fn)); }
	
	// terminals
	async toArray() { return AsyncIter.toArray(this.#source); }
	async reduce(fn, i) { return AsyncIter.reduce(this.#source,fn, i); }
	async find(fn) { return AsyncIter.find(this.#source, fn); }
	async some(fn) { return AsyncIter.some(this.#source, fn); }
	
	// Make it iterable
	[Symbol.asyncIterator]() { return this.#source[Symbol.asyncIterator](); }
}

// Clean pipeline syntax
const users = await AsyncStream(fetchPages('/api/users'))
					.filter((u) => u.status === 'active')
					.map((u) => ({id: u.id, name: u.name.toUpperCase()}))
					.tap((u) => console.log('Processing: ', u.name))
					.take(20)
					.toArray();

// Paginated API With Cursor-Based Pagination
async function* paginateCursor(endpoint, options={}) {
	const { pageSize= 10, headers = {} } = options;
	let cursor = null;
	
	while(true) {
		const url = new URL(endpoint);
		url.searchParams.set('limit', pageSize);
		if(cursor) url.searchParams.set('cursor', cursor);
		
		const res = await fetch(url, {headers});
		if(!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
		
		const {data, nextCursor, total} = await.json();
		
		for (const item of data) {
			yield item;
		}
		
		if(!nextCursor || data.length < pageSize) break;
		cursor = nextCursor;
	}
}

// Works with any cursor-based api (stripe, slack, github, etc.)
for await(const charge of paginateCursor('https://api.stripe.com/v1/charges', {
	headers: { Authorization: 'Bearer sk_...'}
})) {
	await reconcileCharge(charge);
}

// WebSocket Message Stream
async function* websocketStream(url) {
	const ws = new WebSocket(url);
	const queue = [];
	let resolve;
	let done = false;
	
	ws.onmessage = (event) => {
		const data = JSON.parse(event.data);
		if(resolve) { resolve(data); resolve = null; }
		else queue.push(data);
	};
	
	ws.oneerror = (event) => {
		done = true;
		if(resolve) resolve(null);
	};
	
	ws.onclose = () => {
		done = true;
		if(resolve) resolve(null);
	};
	
	await new Promise((res, rej) => {
		ws.onopen = res;
		ws.onerror = rej;
	});
	
	try {
		while (!done) {
			if(queue.length > 0) {
				yield queue.shift();
			} else {
				const value = await new Promise((r) => { resolve = r; });
				if(value === null) break;
				yield value;
			}
		}
	} finally {
		ws.close(); // cleanup on break or error
	}
}

// Consume WebSocket as a simple for-await loop
for await (const message of websocketStream('wss://feed.example.com')) {
	updateDashboard(message);
	if(message.type === 'shutdown') break; // triggers finally -> ws.close()
}


// Server-Sent Events (SSE) Stream
async function* sseStream(url) {
	const res = await fetch(url);
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	
	try {
		while(true) {
			const {done, value} = await reader.read();
			if(done) break;
			
			buffer += decoder.decode(value, {stream: true});
			const lines = buffer.split('\n');
			buffer = lines.pop(); // incomplete line goes to back to buffer
			
			for(const line of lines) {
				if(line.startsWith('data: ')) {
					yield JSON.parse(line.slice(6));
				}
			}
		}
	} finally {
		reader.releaseLock();
	}
}

// AI chat streaming (OPENAI-Style)
for await (const chunk fo sseStream('api/chat/stream')) {
	appendToMessage(chunk.content);
}


// Batch Processing With Rate Limiting
async function rateLimited(source, requestsPerSecond) {
	const interval = 1000 / requestsPerSecond;
	let lastTime = 0;
	
	for await (const item of source) {
		const now = Date.now();
		const elapsed = now - lastTime;
		
		if(elapsed < interval) {
			await new Promise((r) => setTimeout(r, interval - elapsed));
		}
		
		lastTime = Date.now();
		yield item;
	}
}

// Process API calls at max 10/second
const results = AsyncStream.from(fetchPages('/api/items')).batch(10).map(async (batch) => Promise.all(batch.map(item => updateItem(item))));

for await (const batchResult of rateLimited(results, 2)) {
	console.log(`Batch complete: ${batchResult.length} items`);
}


// Error Handling and Resource Cleanup (using finally for automatically cleanup)
async function* managedResource(config) {
	const connection = await openConnection(config);
	console.log('Connection opened');
	
	try {
		while (true) {
			const data = await connection.read();
			if(!data) break;
			yield data;
		}
	} finally {
		// Always runs: normal completion, break, throw or return
		await connection.close();
		console.log('Connection closed.');
	}
}

for await (const row of managedResource(dbConfig)) {
	if(row.id > 1000) break; // triggers finally -> connection.close()
}


// Error Recovery With `retry` Integration

async function* resilientPages(endpoint) {
	let page = 1;
	
	while(true) {
		let data;
		try {
			data = await retry(
				() => fetch(`${endpoint}?page=${page}`).then((r) => {
					if(!r.ok) throw new Error(`Http ${r.status}`);
					return r.json();
				}),
				{maxAttempts: 3, delay: 1000}
			)
		} catch (err) {
			console.error(`Failed to fetch page ${page} after retries: ${err}`);
			return; // Stop the generator gracefully
		}
		
		for(const item of data.items) yield item;
		
		if(!data.hasMore) break;
		page++;
	}
}

// ## 6. Performance: Async Generators vs Eager Collection

// ```
// Approach                Memory         Time-to-First    Cancellable
// ────────────────────────────────────────────────────────────────────
// Eager (collect all)     O(n)           wait for ALL      no
// Async Generator         O(1) per item  immediate         yes (break)
// Async Generator + take  O(k)           immediate         yes
// ```


// For a 10,000-item API paginated in 100-item pages:
// - **Eager**: 100 requests, all items in memory, then process. ~10s to first result.
// - **Generator**: 1 request → yield 100 items → process each → next request. First result in ~100ms.
// - **Generator + take(50)**: Only fetches 1 page (50 items < 100 per page). 99 pages never requested.






