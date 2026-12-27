import { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { ApiError } from '../../utils/apiError';
import * as authService from './auth.service';

const REFRESH_COOKIE_NAME = 'refresh_token';

function refreshCookieOptions() {
  return {
    httpOnly: true,
    secure: true, // OWASP: always Secure — served over HTTPS only (terminate TLS at LB)
    sameSite: 'strict' as const,
    path: '/api/v1/auth',
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };
}

export const loginHandler = asyncHandler(async (req: Request, res: Response) => {
  const { tenantSlug, email, password } = req.body;
  const result = await authService.login({
    tenantSlug,
    email,
    password,
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions());
  res.status(200).json({
    accessToken: result.accessToken,
    user: result.user,
  });
});

export const refreshHandler = asyncHandler(async (req: Request, res: Response) => {
  const rawToken = (req.cookies?.[REFRESH_COOKIE_NAME] ?? req.body.refreshToken) as string | undefined;
  if (!rawToken) throw ApiError.unauthorized('No refresh token');
  const result = await authService.refresh(rawToken, {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  });

  res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, refreshCookieOptions());
  res.status(200).json({ accessToken: result.accessToken });
});

export const logoutHandler = asyncHandler(async (req: Request, res: Response) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME] ?? req.body.refreshToken;
  if (rawToken) {
    await authService.logout(rawToken);
  }
  res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });
  res.status(204).send();
});

export const meHandler = asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) throw ApiError.unauthorized();
  const me = await authService.getMe(req.auth.userId, req.auth.tenantId, req.auth.permissions);
  res.status(200).json(me);
});