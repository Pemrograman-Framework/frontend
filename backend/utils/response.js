// Format response standar: { success, data, error } ditambahkan ke semua JSON di bawah /api.
// Key lama (status, message, items, user, dst.) tetap ada supaya klien web/mobile yang sudah live tidak rusak.
function envelope(statusCode, body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return body;
  if (Object.prototype.hasOwnProperty.call(body, 'success')) return body;

  const failed = statusCode >= 400 || body.status === 'error';
  if (failed) {
    const message = typeof body.error === 'string' ? body.error : body.message || 'Terjadi kesalahan.';
    return {
      success: false,
      ...body,
      data: null,
      error: {
        message,
        ...(body.errors ? { details: body.errors } : {}),
        ...(body.request_id ? { requestId: body.request_id } : {}),
      },
    };
  }

  const { status: _status, message: _message, ...rest } = body;
  return { success: true, ...body, data: Object.prototype.hasOwnProperty.call(body, 'data') ? body.data : rest, error: null };
}

// Middleware: bungkus res.json
function standardizeResponse(_req, res, next) {
  const original = res.json.bind(res);
  res.json = (body) => original(envelope(res.statusCode, body));
  next();
}

module.exports = { envelope, standardizeResponse };
