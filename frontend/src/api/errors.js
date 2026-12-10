const FALLBACK_CODES = { 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 422: 'VALIDATION_ERROR', 429: 'RATE_LIMITED', 503: 'UNAVAILABLE' };

/** Convert Axios failures into the documented API error envelope shape. */
export function getApiError(error) {
  const body = error?.response?.data?.error;
  const status = error?.response?.status;
  return {
    status: status ?? null,
    code: body?.code || FALLBACK_CODES[status] || (error?.code === 'ERR_CANCELED' ? 'CANCELLED' : status ? 'HTTP_ERROR' : 'NETWORK_ERROR'),
    message: body?.message || (status === 429 ? 'Too many requests. Try again shortly.' : status === 503 ? 'This service is temporarily unavailable.' : error?.message || 'The service could not be reached.'),
    requestId: body?.requestId || null,
    details: body?.details || null,
  };
}
