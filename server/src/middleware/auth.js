import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { AppError, asyncHandler } from './errorHandler.js';

export const COOKIE_NAME = 'splitwisely_token';

export function signToken(userId) {
  const secret = process.env.JWT_SECRET || 'splitwisely-local-dev-secret-change-in-production';
  return jwt.sign({ sub: userId.toString() }, secret, { expiresIn: '7d' });
}

export function setAuthCookie(res, token) {
  const isProd = process.env.NODE_ENV === 'production';
  const crossSite = process.env.CROSS_SITE_COOKIES === 'true';
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd && crossSite ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res) {
  const isProd = process.env.NODE_ENV === 'production';
  const crossSite = process.env.CROSS_SITE_COOKIES === 'true';
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd && crossSite ? 'none' : 'lax',
    path: '/',
  });
}

export const requireAuth = asyncHandler(async (req, _res, next) => {
  let token = req.cookies?.[COOKIE_NAME];
  if (!token && req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.slice(7).trim();
  }
  if (!token) {
    throw new AppError('Authentication required', 401);
  }

  let decoded;
  try {
    const secret = process.env.JWT_SECRET || 'splitwisely-local-dev-secret-change-in-production';
    decoded = jwt.verify(token, secret);
  } catch {
    throw new AppError('Invalid or expired session', 401);
  }

  const user = await User.findById(decoded.sub).select('-passwordHash');
  if (!user) {
    throw new AppError('Account no longer exists', 401);
  }

  req.user = user;
  next();
});

