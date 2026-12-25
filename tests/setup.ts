import { vi } from "vitest";

// `server-only` throws outside Next.js's react-server bundler condition;
// stub it in Vitest so server modules can be unit-tested cleanly.
vi.mock("server-only", () => ({}));
