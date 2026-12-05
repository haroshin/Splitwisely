export class AppError extends Error {
  constructor(message, statusCode = 400, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function errorHandler(err, _req, res, _next) {
  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ message: 'Validation failed', details });
  }
  if (err?.name === 'CastError') {
    return res.status(400).json({ message: `Invalid ${err.path}` });
  }
  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    return res.status(409).json({
      message: `${fields.join(', ') || 'Resource'} already exists`,
    });
  }

  const statusCode = err?.statusCode || 500;
  const payload = {
    message: err?.message || 'Internal server error',
  };
  if (err?.details) payload.details = err.details;
  if (process.env.NODE_ENV !== 'production' && statusCode === 500) {
    payload.stack = err?.stack;
  }

  return res.status(statusCode).json(payload);
}

