import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  describeApiError,
  httpRequest,
  normalizeApiPath,
  readMainSession,
  writeMainSession,
} from "./http";

describe("normalizeApiPath", () => {
  it("keeps /api paths", () => {
    expect(normalizeApiPath("/api/Cells")).toBe("/api/Cells");
  });
  it("adds /api to short paths", () => {
    expect(normalizeApiPath("/auth/login")).toBe("/api/auth/login");
    expect(normalizeApiPath("cells")).toBe("/api/cells");
  });
  it("leaves root health routes alone", () => {
    expect(normalizeApiPath("/health")).toBe("/health");
  });
});

describe("describeApiError", () => {
  it("prefers the API message", () => {
    expect(describeApiError(400, { message: "Bad cell" })).toBe("Bad cell");
  });
  it("flattens ASP.NET validation errors", () => {
    expect(describeApiError(400, { errors: { Email: ["Email is required."] } })).toBe("Email is required.");
  });
  it("has friendly fallbacks", () => {
    expect(describeApiError(403, null)).toMatch(/Access denied/);
    expect(describeApiError(500, null)).toBe("Request failed (500).");
  });
});

describe("httpRequest", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(status, body, headers = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }

  it("sends the bearer token and returns data with X-Total-Count", async () => {
    fetch.mockResolvedValue(jsonResponse(200, [{ id: 1 }], { "X-Total-Count": "42" }));
    const res = await httpRequest("/api/cells", { token: "abc" });
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe("/api/cells");
    expect(options.headers.Authorization).toBe("Bearer abc");
    expect(res.data).toEqual([{ id: 1 }]);
    expect(res.totalCount).toBe(42);
  });

  it("throws ApiError with the API message", async () => {
    fetch.mockResolvedValue(jsonResponse(409, { message: "Cell is full." }));
    await expect(httpRequest("/api/cellassignments", { method: "POST", body: "{}" })).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      message: "Cell is full.",
    });
  });

  it("announces 401 for signed-in calls", async () => {
    const listener = vi.fn();
    window.addEventListener("wbc:unauthorized", listener);
    fetch.mockResolvedValue(jsonResponse(401, { message: "Expired" }));
    await expect(httpRequest("/api/cells", { token: "old" })).rejects.toBeInstanceOf(ApiError);
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener("wbc:unauthorized", listener);
  });

  it("reports network failures as status 0", async () => {
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(httpRequest("/api/cells")).rejects.toMatchObject({ status: 0 });
  });
});

describe("main session", () => {
  it("reads token from any of the old field names", () => {
    writeMainSession({ Token: "t1", role: "Personnel" });
    expect(readMainSession().token).toBe("t1");
    writeMainSession(null);
    expect(readMainSession()).toBeNull();
  });
});
