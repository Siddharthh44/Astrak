let currentToken = null;

export function setCsrfToken(token) { currentToken = typeof token === 'string' && token ? token : null; }
export function getCsrfToken() { return currentToken; }
export function clearCsrfToken() { currentToken = null; }
