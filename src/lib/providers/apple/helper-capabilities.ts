import { isRecord } from "@/lib/guards"

/** The helper may advertise capabilities newer than this extension. */
export type RawCapabilities = Readonly<Record<string, unknown>>

interface OperatingSystem {
  name: string
  majorVersion: number
  minorVersion: number
}

/** One Hello reply. Interpret known flags once and keep the original fields for diagnostics. */
export class HelperCapabilities {
  readonly raw: RawCapabilities
  /** Pairing allows an absent version but must reject any unrecognized value. */
  readonly sessionVersion: unknown
  readonly usesBase64: boolean
  readonly canSaveWithoutUsername: boolean
  readonly canOpenNewPasswordForm: boolean
  readonly canFillCodes: boolean
  readonly canSetUpCodes: boolean
  readonly operatingSystem?: OperatingSystem
  readonly automaticStrongPasswordSupport?: number | boolean

  constructor(value?: unknown) {
    const raw = isRecord(value) ? value : {}
    this.raw = raw
    this.sessionVersion = raw.secretSessionVersion
    const enabled = (flag: unknown) => flag === true || flag === 1
    this.usesBase64 = enabled(raw.shouldUseBase64)
    this.canSaveWithoutUsername = enabled(raw.canSaveAccountWithEmptyUserName)
    this.canOpenNewPasswordForm = enabled(
      raw.canOpenPasswordsAppToNewPasswordSheet,
    )
    this.canFillCodes = enabled(raw.canFillOneTimeCodes)
    this.canSetUpCodes = enabled(raw.scanForOTPURI)

    // Some helpers report a number here. Keep its value without inferring a command.
    const support = raw.supportsAutomaticStrongPasswords
    if (typeof support === "number" || typeof support === "boolean")
      this.automaticStrongPasswordSupport = support

    if (isRecord(raw.operatingSystem)) {
      const { name, majorVersion, minorVersion } = raw.operatingSystem
      if (
        typeof name === "string" &&
        typeof majorVersion === "number" &&
        typeof minorVersion === "number"
      )
        this.operatingSystem = { name, majorVersion, minorVersion }
    }
  }
}
