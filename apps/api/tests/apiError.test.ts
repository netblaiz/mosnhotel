import { describe, it, expect } from 'vitest';

describe('ApiError', () => {
  it('builds a 401 unauthorized error with the expected shape', async () => {
    const { ApiError } = await import('../src/utils/apiError');
    const err = ApiError.unauthorized();
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
    expect(err.isOperational).toBe(true);
  });

  it('builds a 403 forbidden error with a custom message', async () => {
    const { ApiError } = await import('../src/utils/apiError');
    const err = ApiError.forbidden('Missing required permission(s): qr:verify');
    expect(err.statusCode).toBe(403);
    expect(err.message).toContain('qr:verify');
  });
});