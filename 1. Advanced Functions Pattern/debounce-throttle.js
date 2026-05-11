// Basic implementation
const debounce = (fn, delay) => {
	let timeoutId;
	
	return (...args) => {
		clearTimeout(timeoutId);
		timeoutId = setTimeout(() => fn(...args), delay);
	}
};

// execution
const search = debounce((query) => {
	fetch(`/api/search=${query}`);
}, 300);

input.addEventListener('input', (e) => search(e.target.value));

/** 
  *	Production Debounce — Leading, Trailing, and MaxWait
  *	Real debounce needs three controls: 
  **/
const debounce = (fn, delay, {leading = false, trailing = true, maxWait} = {}) => {
	let timeoutId;
	let maxWaitId;
	let lastArgs;
	let lastCallTime;
	let lastExecuteTime = 0;
	
	const execute = () => {
		clearTimeout(timeoutId);
		clearTimeout(maxWaitId);
		timeoutId = null;
		maxWaitId = null;
		lastExecuteTime = Date.now();
		fn(...lastArgs);
	}
	
	const debounced = (...args) => {
		lastArgs = args;
		lastCallTime = Date.now();
		const elapsed = lastCallTime - lastExecuteTime;
		
		// Leading edge: fire immediately on first call
		if(leading && !timeoutId) {
			execute();
			// Still set timeout to track the "batch"
			timeoutId = setTimeout(() => {timeoutId = null;}, delay);
			return;
		}
		
		// Reset trailing timer
		clearTimeout(timeoutId);
		timeoutId = setTimeout(() => {
			if(trailing) execute();
			else timeoutId = null;
		}, delay);
		
		// MaxWait: guarantee execution even during continuous calls
		if(maxWait && !maxWaitId) {
			maxWaitId = setTimeout(execute, maxWait);
		}
	};
	
	debounced.cancel = () => {
		clearTimeout(timeoutId);
		clearTimeout(maxWaitId);
		timeoutId = null;
		maxWaitId = null;
	};
	
	debounced.flush = () => {
		if(timeoutId) execute();
	}
	
	return debounced;
}

// Search with maxWait: user gets results every 1s even while typing
const search = debounce(fetchResults, 300, {maxWait: 1000});

// Button click: fire immediately, ignore rapid clicks
const submit = debounce(handleSubmit, 500, {leading: true, trailing: false});

const throttle = (fn, interval) => {
	let lastExecuteTime = 0;
	let timeoutId = null;
	
	const throttled = (...args) => {
		const now = Date.now();
		const elapsed = now - lastExecuteTime;
		
		if(elapsed >= interval) {
			// Enough time passed - execute immediately
			clearTimeout(timeoutId);
			timeoutId = null;
			lastExecuteTime = now;
			fn(...args);
		} else if(!timeoutId) {
			// Schedule trailing call for remaining time
			timeoutId = setTimeout(() => {
				lastExecuteTime = Date.now();
				timeoutId = null;
				fn(...args);
			}, interval - elapsed)
		}
	};
	
	throttled.cancel = () => {
		clearTimeout(timeoutId);
		timeoutId = null;
	};
	
	return throttled;
}


// Cleanup on unmount (React)
useEffect(() => {
  const handleResize = debounce(recalculate, 200);
  window.addEventListener('resize', handleResize);

  return () => {
    handleResize.cancel();  // prevent firing after unmount
    window.removeEventListener('resize', handleResize);
  };
}, []);

const autoSave = debounce(saveDraft, 2000);

// User types → autoSave schedules...
// User clicks "Publish" before the 2s timer fires
const handlePublish = () => {
  autoSave.flush();   // save any pending changes NOW
  publish();
};

const rafThrottle = (fn) => {
	let frameId = null;
	let lastArgs = null;
	
	const throttled = (...args) => {
		lastArgs = args;
		
		if(frameId) return;
		
		frameId = requestAnimationFrame(() => {
			fn(...lastArgs);
			frameId = null;
		});
	};
	
	throttled.cancel = () => {
		if(frameId) {
			cancelAnimationFrame(frameId);
			frameId = null;
		}
	};
	
	return throttled;
}

const updateParallax = rafThrottle((scrollY) => {
	heroElement.style.transform = `translateY(${screenY * 0.5}px)`;
	bgElement.style.transform = `translateY(${screenY * 0.3}px)`;
});

window.addEventListener('scroll', () => {
	updateParallax(window.scrollY);
});


