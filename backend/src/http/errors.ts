export type ErrorDetail = { field?: string; code: string; message: string };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const badRequest = (details?: ErrorDetail[]) => new ApiError(400, 'VALIDATION_ERROR', 'The request is invalid.', details);
export const unauthenticated = () => new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.');
export const forbidden = (message = 'The requested action is not permitted.') => new ApiError(403, 'FORBIDDEN', message);
export const notFound = () => new ApiError(404, 'NOT_FOUND', 'The requested resource was not found.');
export const conflict = (code = 'CONFLICT', message = 'The request conflicts with the current resource state.') => new ApiError(409, code, message);
