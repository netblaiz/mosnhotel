import { Router } from 'express';
import { validate } from '../../middleware/validate.middleware';
import { authRateLimiter, refreshRateLimiter } from '../../middleware/rateLimiter.middleware';
import { requireAuth } from '../../middleware/auth.middleware';
import { loginSchema, refreshSchema, logoutSchema } from './auth.validation';
import { loginHandler, refreshHandler, logoutHandler, meHandler } from './auth.controller';

export const authRouter = Router();

authRouter.post('/login', authRateLimiter, validate(loginSchema), loginHandler);
authRouter.post('/refresh', refreshRateLimiter, validate(refreshSchema), refreshHandler);
authRouter.get('/me', requireAuth, meHandler);
authRouter.post('/logout', validate(logoutSchema), logoutHandler);