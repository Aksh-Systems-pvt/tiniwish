import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "@/lib/safe-redirect";

describe("authentication redirect safety", () => {
  it.each(["https://example.invalid", "//example.invalid", "/\\example.invalid", "javascript:alert(1)", "/%2fexample.invalid", "/%5cexample.invalid", "/%0a/test", "/..//example.invalid", null])("rejects unsafe destination %s", (value) => {
    expect(safeRedirectPath(value)).toBe("/account");
  });
  it("preserves a same-origin path, query, and fragment", () => {
    expect(safeRedirectPath("/account/orders?sort=recent#history")).toBe("/account/orders?sort=recent#history");
  });
});
