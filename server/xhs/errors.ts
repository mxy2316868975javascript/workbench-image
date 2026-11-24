import type { XhsImportErrorCode } from '../../src/lib/xhs'

export class XhsImportError extends Error {
  constructor(
    public readonly code: XhsImportErrorCode,
    message: string,
    public readonly status = 502,
    public readonly detail?: string,
  ) {
    super(message)
    this.name = 'XhsImportError'
  }
}

export class EgoNotFoundError extends Error {
  constructor(public readonly bin: string) {
    super(`ego-browser not found: ${bin}`)
    this.name = 'EgoNotFoundError'
  }
}
