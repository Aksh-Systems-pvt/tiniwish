import "@testing-library/jest-dom";

// Keep unit/integration tests deterministic against in-memory seed unless explicitly overridden
process.env.USE_MEDUSA_CATALOG = "false";


// Explicit non-production fixtures; payment tests replace fetch before any PSP call.
process.env.PHONEPE_MERCHANT_ID = "MERCHANTUAT";
process.env.PHONEPE_SALT_KEY = "ab1c2d3e-f4g5-6789-abcd-ef1234567890";
process.env.PHONEPE_SALT_INDEX = "1";
process.env.PHONEPE_ENV = "sandbox";
process.env.AKSHPAY_ENV = "sandbox";

// Tests must explicitly mock transport; never send fixture data to remote services.
globalThis.fetch = async () => { throw new Error("Network disabled in automated tests"); };
