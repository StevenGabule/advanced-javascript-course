// compose → right-to-left (math convention: f(g(x)))
const compose =
  (...fns) =>
  (x) =>
    fns.reduceRight((acc, fn) => fn(acc), x);

// pipe    → left-to-right (human reading order: x → g → f)
const pipe =
  (...fns) =>
  (x) =>
    fns.reduce((acc, fn) => fn(acc), x);

// compose: read bottom-up mentally
// const process = compose(toUpperCase, trim, sanitize);

// // pipe: read top-down, data flows naturally
// const process = pipe(sanitize, trim, toUpperCase);

// // Both produce the same result
// process(userInput);

// Step 1: Collect functions
const flowPipe = (...fns) => {
  // Step 2: Return a new function waiting for data
  return (x) => {
    // Step 3: When called, chain them
    return fns.reduce(
      (acc, fn) => fn(acc), // Each fn receives the previous result
      x, // Starting with the input
    );
  };
};
const trim = (txt) => txt.trim();
const toUpperCase = (txt) => txt.toUpperCase();

const shout = pipe(trim, toUpperCase, (s) => s + "!!!");

console.log(shout("  hello  "));
// reduce starts: acc = '  hello  '
// fn = trim      → acc = 'hello'
// fn = toUpperCase → acc = 'HELLO'
// fn = (s) => s + '!!!' → acc = 'HELLO!!!'
// returns 'HELLO!!!'

//  Real-World Pattern — Data Transformation Pipeline

// Small, testable, reuseable functions
const parseJSON = (res) => res.json();
const extractUsers = (data) => data.user;
const filterActive = (users) => users.filter((u) => u.isActive);
const sortByName = (users) =>
  [...users].sort((a, b) => a.name.localeCompare(b.name));
const take = (n) => (arr) => arr.slice(0, n); // curried

// Compose them into a pipeline
const getTopActiveUsers = pipe(
  extractUsers,
  filterActive,
  sortByName,
  take(10),
);

// Usage
// fetch("/api/users")
//   .then(parseJSON)
//   .then(getTopActiveUsers)
//   .then(renderUserList);

console.log("asd");

const fetchUser = async (id) => id;
const getOrders = async (user) => user;
const summarize = (orders) => orders;

const pipeAsync =
  (...fns) =>
  (x) =>
    fns.reduce(
      (acc, fn) => acc.then(fn), // .then() unwraps the Promise before passing
      Promise.resolve(x), // Wrap initial value to start the chain
    );

const process = pipeAsync(fetchUser, getOrders, summarize);

// Each stage waits for the prvious to resolve
await process(42);

const when = (predicate, fn) => (x) => (predicate(x) ? fn(x) : x);

const tap = (fn) => (x) => {
  fn(x);
  return x;
};

const processOrder = pipe(
  validateOrder,
  when((order) => order.total > 100, applyDiscount),
  tap((order) => console.log("Processing: ", order.id)),
  calculateTax,
  formatReceipt,
);

const trace = (label) => tap((x) => console.log(`[${label}]`, x));
const process1 = pipe(
  extractUsers,
  trace("after extract"), // [after extract] [{...}, {...}, ...]
  filterActive,
  trace("after filter"), // [after filter] [{...}]
  sortByName,
  take(10),
);

// Currie utilities
const map = curry((fn, arr) => arr.map(fn));
const filter = curry((fn, arr) => arr.filter(fn));
const prop = curry((key, obj) => obj[key]);
const gt = curry((threshold, v) => v > threshold);

// Comose them into a pipeline - no glue code
const getExpensiveItemNames = pipe(
  filter((item) => item.price > 100),
  map(prop("name")),
  map((s) => s.toUpperCase()),
);

getExpensiveItemNames([
  { name: "Keyboard", price: 150 },
  { name: "Mouse", price: 40 },
  { name: "Monitor", price: 500 },
]);
