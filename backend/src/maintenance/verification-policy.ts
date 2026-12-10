import { ApiError } from '../http/errors.js';

/** Fail closed when the completion submitter cannot be established. */
export function assertIndependentCompletion(submitterId: string | null | undefined, verifierId: string) {
  if (!submitterId) throw new ApiError(409, 'CONFLICT', 'A recorded completion submission is required before independent verification.');
  if (submitterId === verifierId) throw new ApiError(403, 'FORBIDDEN', 'A different user must verify the completion submission.');
}
