import React from 'react';
import { getApiError } from '../../api/errors.js';

export function ApiErrorState({ error, onRetry, title = 'Unable to load this information' }) {
  const apiError = getApiError(error);
  const heading = apiError.status === 429 ? 'Request limit reached' : apiError.status === 409 ? 'This record changed' : apiError.status === 503 ? 'Service temporarily unavailable' : title;
  return <section className="card" role="alert" style={{ padding: '1.25rem' }}>
    <h2>{heading}</h2>
    <p>{apiError.message}</p>
    {apiError.requestId && <small>Request ID: <code>{apiError.requestId}</code></small>}
    {onRetry && <button className="btn btn-secondary btn-sm" onClick={onRetry} style={{ marginTop: '.75rem' }}>Retry</button>}
  </section>;
}
