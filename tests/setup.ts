import "@testing-library/jest-dom";

// Keep unit/integration tests deterministic against in-memory seed unless explicitly overridden
process.env.USE_MEDUSA_CATALOG = "false";

