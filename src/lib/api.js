export const apiBaseUrl = '/api'

// Format response standar backend: { success, data, error }. Tetap menerima response lama (tanpa envelope).
export const unwrap = (body) => (body && typeof body === 'object' && body.data != null ? body.data : body)
export const errorMessage = (body, fallback) =>
  (body && body.error && body.error.message) || (body && body.message) || fallback
