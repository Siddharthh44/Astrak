export function readPageResponse(response) {
  const body = response?.data;
  return {
    items: Array.isArray(body?.data) ? body.data : [],
    meta: body?.meta ?? null,
  };
}

export function displayMetric(value) {
  return value === null || value === undefined ? 'Unavailable' : value;
}
