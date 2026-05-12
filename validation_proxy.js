// *** The Problem — Validation That's Easy to Skip

// The typical approach: validate before use
function createUser(data) {
	if (typeof data.name !== 'string' || data.name.length < 2) {
		throw new Error('Invalid name');
	}
	if (!data.email.includes('@')) {
		throw new Error('Invalid email');
	}
	return data;
}

// const user = createUser({ name: 'Alice', email: 'alice@test.com' });
// console.log({ user });

// user.name = ''; 					 // invalid - no one checks
// user.email = 'broken'; 		 // invalid - no one checks
// user.age = 'not a number'; // wrong type - no one checks
// user.hackField = true;		 // unknow property - no one checks
// console.log({ user });

// Validator Combinators — Composable Rule Factories
const validation = {
	// type checks
	string: (value, key) => typeof value !== 'string' ? `${key} must be a string` : null,
	number: (value, key) => typeof value !== 'number' || Number.isNaN(value) ? `${key} must be a number` : null,
	boolean: (value, key) => typeof value !== 'boolean' || Number.isNaN(value) ? `${key} must be a boolean` : null,
	// constraint checks
	min: (n) => (value, key) => value < n ? `${key} must be a >= ${n}` : null,
	max: (n) => (value, key) => value > n ? `${key} must be a <= ${n}` : null,
	minLength: (n) => (value, key) => (typeof value === 'string' && value.length < n) ? `${key} must be at least ${n} characters` : null,
	maxLength: (n) => (value, key) => (typeof value === 'string' && value.length > n) ? `${key} must be at most ${n} characters` : null,
	pattern: (regex, msg) => (value, key) => (typeof value === 'string' && !regex.test(value)) ? `${key}: ${msg || 'invalidformat'}` : null,
	email: () => (value, key) => (typeof value !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) ? `${key} must be a valid email` : null,
	url: () => (value, key) => {
		try {
			new URL(value);
			return null;
		} catch {
			return `${key} must be a valid URL`;
		}
	},
	oneOf: (values) => (value, key) => !values.includes(value) ? `${key} must be one of: ${values.join(', ')}` : null,
	required: () => (value, key) => value == null || value === '' ? `${key} is required` : null,
	optional: (validator) => (value, key) => value == null ? null : validator(value, key),
	compose: (...validators) => (value, key) => {
		for (const v of validators) {
			const error = v(value, key);
			if (error) return error;
		}
		return null;
	},
	// collect all errors (for form-style validation)
	all: (...validators) => (value, key) => {
		const errors = validateors.map((v) => v(value, key)).filter(Boolean);
		return errors.length > 0 ? errors : null;
	},
	// Custom validator
	custom: (fn, msg) => (value, key) => fn(value) ? null : `${key}: ${msg || 'validation failed'} `
};

// Composing validators
const nameValidator = validation.compose(validation.string, validation.minLength(2), validation.maxLength(50));

// Positive number between 0-150
const ageValidator = validation.compose(validation.nubmer, validation.min(0), validation.max(150));

// Email that's required
const emailValidator = validation.compose(validation.required(), validation.email());

// Optional URL
const websiteValidator = validation.optional(validation.url());

// Custom business rule
const usernameValidator = validation.compose(
	validation.string,
	validation.minLength(3),
	validation.maxLength(20),
	validation.pattern(/^[a-zA-Z0-9_]+$/, 'only letters, numbers, and underscores'),
	validation.custom((v) => !['admin', 'root', 'system'].includes(v.toLowerCase()), 'reserved username')
)

// The Validation Proxy — Schema-Enforced Objects
class SchemaViolation extends Error {
	constructor(key, message, value) {
		super(message);
		this.name = 'SchemaViolation';
		this.key = key;
		this.value = value;
	}
}

const createModel = (schema, options = {}) => {
	const {
		strict = true, 					// reject unknown properties
		coerce = false, 			  // attempt type coercion before validation 
		onViolation = 'throw', 	// 'throw' | 'warn' | 'silent'
		defaults = {}, 					// default value for properties
	} = options;

	const target = { ...defaults };

	const handleViolation = (key, message, value) => {
		const error = new SchemaViolation(key, message, value);
		if (onViolation === 'throw') throw error;
		if (onViolation === 'warn') console.warn(`[Validation] ${message}`);
		return false;
	};

	const proxy = new Proxy(target, {
		set(obj, key, value, receiver) {
			// Special properties bypass validation
			if (typeof key === 'symbol') return Reflect.set(obj, key, value, receiver);

			// Strict mode: reject unknown properties
			if (strict && !(key in schema)) {
				return handleViolation(key, `Unknown property: "${key}"`, value);
			}

			const validator = schema[key];
			if (!validator) return Reflect.set(obj, key, value, receiver);

			// Optional coercion
			let coerced = value;
			if (coerce) {
				coerced = attemptCoercion(schema, key, value);
			}

			// run validation
			const error = validator(coerced, key);
			if (error) {
				if (Array.isArray(error)) {
					// V.all returned multiple errors
					return handleViolation(key, error.join('; '), coerced);
				}
				return handleViolation(key, error, coerced);
			}

			return Reflect.set(obj, key, coerced, receiver);
		},

		deleteProperty(obj, key) {
			const validator = schema[key];
			// check if property is required (has V.Required in its chain)
			if (validator) {
				const requiredCheck = validator(undefined, key);
				if (requiredCheck && requiredCheck.includes('required')) {
					return handleViolation(key, `Cannot delete required property: "${key}"`, undefined);
				}
			}
			return Reflect.deleteProperty(obj, key);
		},

		get(obj, key, receiver) {
			if (key === '$validate') return () => validateAll(obj, schema);
			if (key === '$errors') return () => collectErrors(obj, schema);
			if (key === '$toJSON') return () => ({ ...obj });
			if (key === '$schema') return schema;

			return Reflect.get(obj, key, receiver);
		}
	});

	return proxy;
}

const attemptCoercion = (schema, key, value) => {
	// Simple type coercion for common cases
	if (typeof value === 'string') {
		// try number coersion if schema expects number
		const asNum = Number(value);
		if (!isNaN(asNum) && value.trim() !== '') return asNum;
	}
	return value;
}

const validateAll = (obj, schema) => {
	const errors = {};
	for (const [key, valid] of Object.entries(schema)) {
		const error = valid(obj[key], key);
		if (error) errors[key] = Array.isArray(error) ? error : [error];
	}
	return Object.keys(errors).length === 0 ? null : errors;
}

const collectErrors = (obj, schema) => {
	return validateAll(obj, schema) ?? {};
}

// *** Using the Validation Proxy

// Basic Schema
const UserSchema = {
	name: validation.compose(validation.required(), validation.string, validation.minLength(2), validation.maxLength(50)),
	email: validation.compose(validation.required(), validation.email()),
	age: validation.compose(validation.required(), validation.number, validation.min(0), validation.max(150)),
	role: validation.compose(validation.required(), validation.oneOf(['admin', 'user', 'guest'])),
	website: validation.optional(validation.url()),
	bio: validation.optional(validation.compose(validation.string, validation.maxLength(500))),
};

const user = createModel(UserSchema, { default: { role: 'user' } });


// Valid assignments
user.name = 'Alice';
user.email = 'alice@test.com';
user.age = 30;
user.website = 'https://alice.dev';
// user.role = 'user';

// // Invalid assignments — throw SchemaViolation
// user.name = '';          // SchemaViolation: name must be at least 2 characters
// user.email = 'not-email';// SchemaViolation: email must be a valid email
// user.age = -5;           // SchemaViolation: age must be >= 0
// user.age = 'thirty';     // SchemaViolation: age must be a number
// user.role = 'superuser'; // SchemaViolation: role must be one of: admin, user, guest
// user.hackProp = true;    // SchemaViolation: Unknown property: "hackProp"

/** 
 * ### Bulk Validation  
 * */

const errors = user.$validate();
if (errors) {
	console.log(errors);
	// { name: ['name is required'], email: ['email is required'] }
}

// Get current errors without throwing
const currentErrors = user.$errors();


/**
 * ### Soft Validation Mode (For Forms)
 */

// Don't - collect errors silently for form UX
const formData = createModel(UserSchema, {
	strict: false,					// allow extra fields
	onViolation: 'silent',	// don't throw on invalid set
	defaults: { role: 'user' }
})

formData.name = ''; 		// silently rejected - value not set
formData.name = 'Al'; 	// accepted
formData.email = 'x'; 	// silently rejected

// check validity at submission time
const errors = formData.$validate();
if (errors) showFormErrors(errors);
else submitForm(formData.$toJSON());

// Nested Schema Validation - Deep Objects
const createNestedModel = (schema, options = {}) => {
	const proxy = createModel(schema._root || {}, options);

	// Wrap nested schemas as sub-proxies
	for (const [key, subSchema] of Object.entries(schema)) {
		if (key === '_root') continue;
		if (typeof subSchema === 'object' && !subSchema.call) {
			// it's nested schema, not a validator function
			const nested = createNestedModel(subSchema, options);
			Reflect.set(proxy, key, nested);
		}
	}

	return proxy;
}

// Alternative: validation of nested paths
const deepValidator = (nestedSchema) => (value, key) => {
	if (value === null || typeof value !== 'object') {
		return `${key} must be an object`;
	}

	for (const [subKey, validator] of Object.entries(nestedSchema)) {
		const error = validator(value[subKey], `${key}.${subKey}`);
		if (error) return error;
	}

	return null;
}

// Usage
const OrderSchema = {
	id: validation.compose(validation.required(), validation.string),
	total: validation.compose(validation.required(), validation.number, validation.min(0)),
	status: validation.compose(validation.required(), validation.oneOf(['pending', 'paid', 'shipped', 'delivered'])),
	billing: deepvalidation({
		name: validation.compose(validation.required(), validation.string, validation.min(2)),
		email: validation.compose(validation.required(), validation.email()),
		zip: validation.compose(validation.required(), validation.pattern(/^\d{5}(-\d{4})?$/, 'invalid ZIP code')),
	})
}

const order = createModel(OrderSchema);
order.id = 'ORD-001';
order.total = 99.99;
order.status = 'pending';
order.billing = {
	name: 'Alice',
	email: 'a@b.com',
	zip: '9821'
}; // validated recursively

order.billing = {
	name: '',
	email: 'bad',
}; // SchemaViolation: billing.name must be at least 2 characters

/**
 * Type Coercion — Forgiving Input, Strict Storage
 * 
 * Form inputs always produce strings. URL params are strings. CSV imports are strings.
 * Coercion lets the proxy accept `"30"` and store `30`:
 **/

const user = createModel(UserSchema, { coerce: true });
user.age = '30';						// coerced to 30, stored as number
user.age = 'not-a-number';  // coercion fails -> validation fails -> SchemaViolation
// This is what Mongoose does: define a type in the schema, and the model coerces input before validation.
// The proxy stores the coerced value, so downstream code always sees the correct type.


/**
 * Immutable Validated Snapshots — Freezing After Validation
 */
const createValidatedSnapshot = (schema, data) => {
	// validate all fields
	const errors = {};
	const result = {};

	for (const [key, validator] of Object.entries(schema)) {
		const error = validator(data[key], key);
		if (error) {
			errors[key] = Array.isArray(error) ? error : [error];
		} else {
			result[key] = data[key];
		}
	}

	if (Object.keys(errors).length > 0) {
		const err = new Error('Validation failed');
		err.errors = errors;
		throw err;
	}

	return Object.freeze(result); // immutable - can't be corrupted
}

// usage: validate once, freeze forever
const user = createValidatedSnapshot(UserSchema, {
	name: 'Alice',
	email: 'alce@test.com',
	age: 30,
	role: 'admin'
})

user.name = 'Bob';		// silently fails (frozen) - or throws in strict mode
user.hack = true;			// silently fails (frozen)
// Use this for **API response validation**: parse the response, validate against schema, freeze the result. 
// Downstream code gets a guaranteed-valid, immutable object.


/**
 * Real-World Integration — Form Validation Hook
 */
function useValidatedForm(schema, initialValues = {}) {
	const [values, setValues] = useState(initialValues);
	const [errors, setErorrs] = useState({});
	const [touched, setTouched] = useState({});

	const validate = useCallback((field, value) => {
		const validator = schema[field];
		if (!validator) return null;
		const error = validator(value, field)
		return error;
	}, [schema]);

	const setValue = useCallback((field, value) => {
		setValues(prev => ({ ...prev, [field]: value }));
		setTouched(prev => ({ ...prev, [field]: true }));
		const error = validate(field, value);
		setErorrs((prev) => {
			if (error) return { ...prev, [field]: Array.isArray(error) ? error : [error] };
			const { [field]: _, ...rest } = prev;
			return rest;
		})
	}, [validate]);

	const validateAll = useCallback(() => {
		const allErrors = {};
		for (const [key, validator] of Object.entries(schema)) {
			const error = validator(values[key], key);
			if (error) allErrors[key] = Array.isArray(error) ? error : [error];
		}
		setErrors(allErrors);
		setTouched(Object.fromEntries(Object.keys(schema).map((k) => [k, true])));
		return Object.keys(allErrors).length === 0;
	}, [schema, values])

	return {
		values,
		errors,
		touched,
		setValue,
		validateAll,
		isValid: Object.keys(errors).length === 0,
		getFieldProps: (field) => ({
			value: values[field] ?? '',
			onChange: (e) = setValue(field, e.target.value),
			onBlur: () => setTouched(prev => ({ ...prev, [field]: true }))
		}),
		getFieldError: (field) => touched[field] ? errors[field]?.[0] : null
	};
}

function RegistrationForm() {
	const { getFieldProps, getFieldError, validateAll, isValid, values } = useValidatedForm(UserSchema)

	const handleSubmit = (e) => {
		e.preventDefault();
		if (validateAll()) submitRegistration(values);
	}

	return (
		<form onSubmit={handleSubmit}>
			<input {...getFieldProps('name')} />
			{getFieldError('name') && <span className='error'>{getFieldError('name')}</span>}

			<input {...getFieldProps('email')} />
			{getFieldError('email') && <span className='error'>{getFieldError('email')}</span>}

			<button type='submit' disabled={!isValid}>Register</button>
		</form>
	)
}
// The same validator functions used in the proxy work directly in the React hook. One schema definition,
// two usage modes: proxy for runtime enforcement, hook for form UX.







