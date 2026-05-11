// Generic curry function
const curry = (fn) => {
  const curried = (...args) => {
    if (args.length >= fn.length) {
      return fn.apply(this, args);
    }

    return (...nextArgs) => curried(...args, ...nextArgs);
  };

  return curried;
};

// Usage
// const add = (a, b, c) => a + b + c;
// const curriedAdd = curry(add);
// console.log(curriedAdd(1)(2)(3)); // 6
// console.log(curriedAdd(1, 2)(3)); // 6
// console.log(curriedAdd(1)(2, 3)); // 6
// const foo = (a, b = 2, ...rest) => {};
// console.log(foo.length); // 1 — only counts `a`

const request = curry((method, baseUrl, endpoint, data) => {
  return fetch(`${baseUrl}${endpoint}`, {
    method,
    body: JSON.stringify(data),
    headers: { "Content-Type": "application/json" },
  });
});

// Build your SDK in 3 lines
const api = request("POST")("https://api.example.com");
const createUser = api("/users");
const createPost = api("/posts");

// Consumer code is dead simple
// createUser({ name: "John" });
// createPost({ title: "Hello World" });

const multiply = curry((a, b) => a * b);
const double = multiply(2);
const triple = multiply(3);

console.log([1, 2, 3].map(double)); // [2, 4, 6]
console.log([1, 2, 3].map(triple)); // [3, 6, 9]
