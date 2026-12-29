// A Labby request that failed for a reason the person can act on. The api answers with its
// status, message and code; the worker reads the status to tell a refusal from an outage.
export class LabbyError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}
