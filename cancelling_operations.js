const controller = new AbortController();
const { signal } = controller;

// Pass signal to fetch - it's a native API, not a library
fetch("/api/data", { signal })
  .then((r) => r.json())
  .then((data) => console.log(data))
  .catch((err) => {
    if (err.name === "AbortError") {
      console.log("Request was cancelled");
    } else {
      console.error("Actual error:", err);
    }
  });
// Later: cancel the request
controller.abort();
// The HTTP connection is ACTUALLY closed at the network level
// The server can detect the disconnection and stop processing

// APIs That Accept `AbortSignal` Natively

fetch(url, { signal });

// addEventListener (auto-removes listener on abort)
element.addEventListener("click", handler, { signal });

// ReadableStream
stream.pipeTo(writable, { signal });

// Web Locks API
navigator.locks.request("my-lock", { signal }, callback);

class CancelledError extends Error {
  constructor(reason = "Operation cancelled") {
    super(reason);
    this.name = "CancelledError";
  }
}

const isCancelled = (error) =>
  error.name === "AbortError" || error instanceof CancelledError;

const cancellableFetch = (url, options = {}) => {
  const controller = new AbortControllert();
  const promise = fetch(url, {
    ...options,
    signal: controller.signal,
  }).then((res) => {
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${res.statusText}`);
      err.status = res.status;
      err.response = res;
      throw err;
    }
    return res;
  });

  return {
    promise,
    cancel: (reason) => controller.abort(reason),
    signal: controller.signal,
  };
};

const { promise, cancel } = cancellableFetch("/api/users");

// Auto-cancel after 5 seconds
const timeout = setTimeout(() => cancel("Timeout"), 5000);

try {
  const res = await promise;
  clearTimeout(timeout);
  const data = await res.json();
  renderUsers(data);
} catch (err) {
  if (isCancelled(err)) {
    console.log("Request cancelled - no action needed.");
  } else {
    showError(err.message);
  }
}

// Search With Automatic Previous-Request Cancellation
const createSearchHandler = (endpoint, renderFn) => {
  let activeController = null;

  return async (query) => {
    // Cancel the previous in-flight request
    if (activeController) activeController.abort();

    // Don't search on empty input
    if (!query.trim()) {
      renderFn([]);
      return;
    }

    const controller = new AbortController();
    activeController = controller;

    try {
      const res = await fetch(`${endpoint}?q=${encodeURIComponent(query)}`, {
        signal: controler.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();

      // Only render if this is still the active Request
      // (guards against race conditions even without cancellation)
      if (!controller.signal.aborted) {
        renderFn(data.results);
      }
    } catch (err) {
      if (!isCancelled(err)) {
        console.error("Search failed:", err);
      }
      // AbortError is expected and silently ignored
    }
  };
};

const handleSearch = createSearchHandler("/api/search", renderResults);

// Combine with debounce for the full pattern
const debouncedSearch = debounce(handleSearch, 300);
searchInput.addEventListener("input", (e) => debouncedSearch(e.target.value));

// React Integration — Cancelling on Unmount and Dependency Change
function useCancellableFetch(url, options = {}) {
  const [state, setState] = useState({
    data: null,
    error: null,
    loading: true,
  });

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    const fetchData = async () => {
      setState((s) => ({ ...s, loading: true, error: null }));

      try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        if (mounted) setState({ data, error: null, loading: false });
      } catch (err) {
        if (mounted && !isCancelled(err)) {
          setState({ data: null, error: err, loading: false });
        }
      }
    };

    fetchData();

    return () => {
      mounted = false;
      controller.abort(); // cancel in-flight request
    };
  }, [url]); // re-runs (and cancels previous) when URL changes

  return state;
}

// Usage: request auto-cancels when userId changes or component unmounts
function UserProfile({ userId }) {
  const { data, error, loading } = useCancellableFetch(`/api/users/${userId}`);
  if (loading) return <Spinner />;
  if (error) return <ErrorMessage error={error} />;
  return <Profile user={data} />;
}

// Cancelling Polling
function usePolling(url, intervalMs = 5000) {
  const [data, setData] = useState();

  useEffect(() => {
    const controller = new AbortController();

    const poll = async () => {
      while (!controller.signal.aborted) {
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (res.ok) setData(await res.json());
        } catch (err) {
          if (isCancelled(err)) return; // expected on cleanup
          console.error("Poll error:", err);
        }

        // Wait for interval, but also respect cancellation during the wait
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, intervalMs);
          constroller.signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
    };

    poll();
    return () => controller.abort();
  }, [url, intevalMs]);

  return data;
}

// `CancellableTask` — Multi-Step Operations With Cleanup
// For operations that span multiple async steps, timers, and resources:
class CancellableTask {
  #controller;
  #cleanups = [];
  #reason = undefined;

  constructor(parentSignal) {
    this.#controller = new AbortController();

    // If a parent signal exists, link to it
    if (parentSignal) {
      if (parentSignal.aborted) {
        this.#controller.abort(parentSignal.reason);
      } else {
        parentSignal.addEventListener(
          "abort",
          () => {
            this.#controller.abort(parentSignal.reason);
          },
          { once: true },
        );
      }
    }
  }

  get signal() {
    return this.#controller.signal;
  }
  get cancelled() {
    return this.#controller.signal.aborted;
  }

  // Register a cleanup function (times, event listeners, connections)
  onCancel(fn) {
    if (this.cancelled) {
      fn(); // already cancelled - run immediately
      return;
    }
    this.#cleanups.push(fn);
    // Also allow cleanup via signal event
    this.#controller.signal.addEventListener("abort", fn, { once: true });
  }

  throwIfCancelled() {
    if (this.cancelled) {
      throw new CancelledError(this.#reason || "Task cancelled");
    }
  }

  // Cancel with optional reason
  cancel(reason = "Task cancelled") {
    if (this.cancelled) return;
    this.#reason = reason;
    this.#controller.abort(reason);

    // Run registered cleanups
    for (const fn of this.#cleanups) {
      try {
        fn();
      } catch (e) {
        console.error("Cleanup error:", e);
      }
    }
    this.#cleanups.length = 0;
  }

  // Create a child task (cancelled when parent is cancelled)
  child() {
    return new CancellableTask(this.signal);
  }
}

// Using `CancellableTask` in Multi-Step Workflows
async function importUsers(file, task) {
  // Step 1: Parse the file
  task.throwIfCancelled();
  const rows = await parseCSV(file);

  // Step 2: Validate each row (check cancellation periodically)
  const validated = [];
  for (const row of rows) {
    task.throwIfCancelled(); // Check every iteration
    const result = await validateRow(row);
    if (result.valid) validated.push(result.data);
  }

  // Step 3: Upload in batches
  const BATCH_SIZE = 50;
  for (let i = 0; i < validated.length; i += BATCH_SIZE) {
    task.throwIfCancelled();
    const batch = validated.slice(i, i + BATCH_SIZE);
    await fetch("/api/users/batch", {
      method: "POST",
      body: JSON.stringify(batch),
      signal: task.signal, // pass signal to fetch
    });
    onProgress({ completed: i + batch.length, total: validated.length });
  }

  return { imported: validated.length };
}

const task = new CancellableTask();

// Wire up cancel button
cancelBtn.onClick = () => task.cancel("user cancelled import");

try {
  const result = await importUsers(csvFile, task);
  showSuccess(`Imported ${result.imported} users`);
} catch (err) {
  if (isCancelled(err)) showToast("Import cancelled");
  else showError(err.message);
}

async function processOrders(orderIds, parentTask) {
  const results = [];

  for (const orderId of orderIds) {
    parentTask.throwIfCancelled();

    // Each other gets its own child task
    const childTask = parentTask.child();

    // Timeout per individual order (child cancels, parent continues)
    const timer = setTimeout(() => childTask.cancel("Order timeout"), 10000);
    childTask.onCancel(() => clearTimeout(timer));

    try {
      const result = await processOrder(orderId, childTask);
      result.push({ orderId, status: "success", result });
    } catch (err) {
      if (isCancelled(err)) {
        results.push({ orderId, status: "timeout" });
      } else {
        results.push({ orderId, status: "error", error: err.message });
      }
    }
  }

  return results;
}

// Cancel parent -> all children cancel too
const task = new CancellableTask();
setTimeout(() => task.cancel("Global timeout"), 60000);
const results = await processOrders(orderIds, task);

// `AbortSignal.any` and `AbortSignal.timeout` — Modern Conveniences
const res = await fetch("/api/data", {
  signal: AbortSignal.timeout(5000), // Auto-aborts after 5s
});

// AbortSignal.any (chrome 116+): cancel when ANY signal fires
const userCancel = new AbortController();
cancelBtn.onclick = () => userCancel.abort();

const res = await fetch("/api/data", {
  signal: AbortSignal.any([AbortSignal.timeout(10000), userCancel.signal]),
});

// `AbortSignal.any` composes signals without manual wiring. Before it existed, you needed the parent-child `CancellableTask`
// pattern above. For new code targeting modern browsers, prefer the native API.
// Pattern: Cancellable `addEventListener` Scopes

// Clean up all event listeners with one abort
function setupInteraction(element) {
  const controller = new AbortController();
  const { signal } = controller;

  element.addEventListener("mouseenter", handleHover, { signal });
  element.addEventListener("mouseleave", handleLeave, { signal });
  element.addEventListener("click", handleClick, { signal });
  element.addEventListener("keydown", handleKey, { signal });
  window.addEventListener("resize", handleResize, { signal });
  document.addEventListener("scroll", handleScroll, { signal });

  // One call removes ALL listeners
  return () => controller.abort();
}

const cleanup = setupInteraction(cardElement);
