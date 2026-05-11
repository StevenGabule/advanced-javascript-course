// Async Iterators & Generators — Streaming Data Without Loading It All Into Memory

// 1. The Problem — Eager Loading Doesn't Scale
const getAllUsers = async () => {
	let page = 1;
	let allUsers = [];
	
	while(true) {
		const res = await fetch(`/api/users?page=${page}&limit=100`);
		const data = await res.json();
		allUsers.push(...data.items);
		
		if(!data.hasMore) break;
		page++;
	}
	
	return allUsers;
}

const users = await getAllUsers();
users.forEach((u) => processUser(u));

// Async Generators — The Foundation
async function* fetchPages(endpoint, pageSize=100) {
	let page = 1;
	let hasMore = true;
	
	while(hasMore) {
		const res = await fetch(`${endpoint}?page=${page}&limit=${pageSize}`);
		if(!res.ok) throw new Error(`API err: ${res.status} on page ${page}`);
		
		const data = await res.json();
		
		for(const item of res.json()) {
			yield item; 
		}
		
		hasMore = data.hasMore;
		page++;
	}
}

// Process items as they arrive - no waiting for all pages
for await (const user of fetchPages('/api/users')) {
	await processUser(user);
}

// Early termination: only fetch what you need
for await (const user of fetchPages('/api/users')) {
	if(user.role === 'admin') {
		console.log('Found admin:', user.name);
		break; // stop fetching - remaining pages are never requested
	}
}










