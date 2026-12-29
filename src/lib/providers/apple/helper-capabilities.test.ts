import { describe, expect, it } from "vitest"
import { HelperCapabilities } from "./helper-capabilities"

describe("HelperCapabilities", () => {
  it("interprets a Hello without losing raw or future fields", () => {
    const operatingSystem = { name: "macos", majorVersion: 26, minorVersion: 0 }
    const raw = {
      shouldUseBase64: true,
      canSaveAccountWithEmptyUserName: true,
      canOpenPasswordsAppToNewPasswordSheet: true,
      canFillOneTimeCodes: true,
      scanForOTPURI: true,
      supportsAutomaticStrongPasswords: 1,
      operatingSystem,
      futureFeature: { mode: "test" },
    }
    const capabilities = new HelperCapabilities(raw)
    expect(capabilities).toMatchObject({
      usesBase64: true,
      canSaveWithoutUsername: true,
      canOpenNewPasswordForm: true,
      canFillCodes: true,
      canSetUpCodes: true,
      automaticStrongPasswordSupport: 1,
      operatingSystem,
    })
    expect(capabilities.sessionVersion).toBeUndefined()
    expect(capabilities.raw).toStrictEqual(raw)
  })

  it.each([null, undefined, 1, "unsupported", []])(
    "defaults to no capabilities for %j",
    (value) => {
      const capabilities = new HelperCapabilities(value)
      expect(capabilities.raw).toEqual({})
      expect(capabilities.canFillCodes).toBe(false)
      expect(capabilities.canSetUpCodes).toBe(false)
      expect(capabilities.automaticStrongPasswordSupport).toBeUndefined()
      expect(capabilities.operatingSystem).toBeUndefined()
    },
  )

  it("handles numeric flags without treating every nonzero value as enabled", () => {
    const capabilities = new HelperCapabilities({
      shouldUseBase64: 1,
      canFillOneTimeCodes: 0,
      scanForOTPURI: 2,
    })
    expect(capabilities.usesBase64).toBe(true)
    expect(capabilities.canFillCodes).toBe(false)
    expect(capabilities.canSetUpCodes).toBe(false)
  })

  it("keeps unrecognized values for diagnostics without enabling features", () => {
    const raw = {
      shouldUseBase64: false,
      canFillOneTimeCodes: "false",
      scanForOTPURI: "true",
      operatingSystem: { name: "macos", majorVersion: 26 },
      supportsAutomaticStrongPasswords: 2,
    }
    const capabilities = new HelperCapabilities(raw)
    expect(capabilities.canFillCodes).toBe(false)
    expect(capabilities.canSetUpCodes).toBe(false)
    expect(capabilities.usesBase64).toBe(false)
    expect(capabilities.operatingSystem).toBeUndefined()
    expect(capabilities.automaticStrongPasswordSupport).toBe(2)
    expect(capabilities.raw).toEqual(raw)
  })
})
