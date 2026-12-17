// tests/passkey/helpers/env-routes.ts
//
// First import of routes.test.ts. lib/mongodb.ts reads MONGODB_URI when it is first imported, which
// happens (through the route modules) before the test body runs - so the URI of this file's private
// database has to be in place at import time. A placeholder keeps the import from throwing when the
// suite is skipped because TEST_MONGODB_URI is not set.
import { testDbUri } from "./test-env";

process.env.MONGODB_URI = testDbUri("routes") ?? "mongodb://127.0.0.1:1/oasys_unavailable_test";
