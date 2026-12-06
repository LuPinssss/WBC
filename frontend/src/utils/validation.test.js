import { describe, expect, it } from "vitest";
import { passwordStrengthError } from "./validation";

describe("passwordStrengthError (same rule as the API)", () => {
  it("accepts strong passwords", () => {
    expect(passwordStrengthError("Strong@2026")).toBeNull();
  });
  it.each([
    ["short", "Ab1!"],
    ["no uppercase", "lowercase1!"],
    ["no lowercase", "UPPERCASE1!"],
    ["no digit", "NoDigits!!"],
    ["no special character", "NoSpecial123"],
  ])("rejects a password with %s", (_label, pwd) => {
    expect(passwordStrengthError(pwd)).not.toBeNull();
  });
});
