import argon2 from 'argon2';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { ApiError } from '../../utils/apiError';
import { getEnabledModules } from '../../utils/tenantModules';
import { recordAudit } from '../audit/audit.service';
import { issueRefreshToken, rotateRefreshToken, revokeRefreshToken, signAccessToken } from './token.service';

interface LoginInput {
  tenantSlug: string;
  email: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}

// Argon2id: OWASP-recommended password hashing (memory-hard, resistant to
// GPU/ASIC cracking). Tuned params balance security and request latency.
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // ~19 MB
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export async function login(input: LoginInput) {
  const tenant = await prisma.tenant.findUnique({ where: { slug: input.tenantSlug } });
  if (!tenant || tenant.status !== 'ACTIVE') {
    throw ApiError.unauthorized('Invalid credentials');
  }

  const user = await prisma.staffUser.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email: input.email.toLowerCase() } },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });

  // Constant response shape whether the user exists or not — avoid user enumeration (OWASP A07).
  if (!user || user.status !== 'ACTIVE') {
    throw ApiError.unauthorized('Invalid credentials');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordAudit({
      tenantId: tenant.id,
      actorType: 'STAFF',
      actorId: user.id,
      action: 'auth.login.blocked_locked_account',
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
    throw ApiError.forbidden('Account temporarily locked due to failed login attempts');
  }

  const passwordValid = await argon2.verify(user.passwordHash, input.password).catch(() => false);

  if (!passwordValid) {
    const attempts = user.failedLoginAttempts + 1;
    const shouldLock = attempts >= env.ACCOUNT_LOCKOUT_THRESHOLD;

    await prisma.staffUser.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: shouldLock ? 0 : attempts,
        lockedUntil: shouldLock
          ? new Date(Date.now() + env.ACCOUNT_LOCKOUT_MINUTES * 60_000)
          : user.lockedUntil,
      },
    });

    await recordAudit({
      tenantId: tenant.id,
      actorType: 'STAFF',
      actorId: user.id,
      action: 'auth.login.failed',
      metadata: { attempts, locked: shouldLock },
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    throw ApiError.unauthorized('Invalid credentials');
  }

  await prisma.staffUser.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  const permissions = user.role.permissions.map((rp) => rp.permission.key);

  const accessToken = signAccessToken({
    userId: user.id,
    tenantId: tenant.id,
    propertyId: user.propertyId,
    roleId: user.roleId,
    permissions,
  });
  const refreshToken = await issueRefreshToken(user.id, {
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  await recordAudit({
    tenantId: tenant.id,
    actorType: 'STAFF',
    actorId: user.id,
    action: 'auth.login.success',
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
  });

  return {
    accessToken,
    refreshToken,
    user: { id: user.id, email: user.email, role: user.role.name, tenantId: tenant.id },
  };
}

export async function refresh(rawRefreshToken: string, meta: { ipAddress?: string; userAgent?: string }) {
  const result = await rotateRefreshToken(rawRefreshToken, meta);
  if (!result) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }

  const user = await prisma.staffUser.findUnique({
    where: { id: result.userId },
    include: { role: { include: { permissions: { include: { permission: true } } } } },
  });

  if (!user || user.status !== 'ACTIVE') {
    throw ApiError.unauthorized('Account no longer active');
  }

  const permissions = user.role.permissions.map((rp) => rp.permission.key);
  const accessToken = signAccessToken({
    userId: user.id,
    tenantId: user.tenantId,
    propertyId: user.propertyId,
    roleId: user.roleId,
    permissions,
  });

  return { accessToken, refreshToken: result.newRawToken };
}

export async function logout(rawRefreshToken: string): Promise<void> {
  await revokeRefreshToken(rawRefreshToken);
}

/**
 * Who am I? Lets a client that only holds an access token (for example after
 * a page reload restored the session from the refresh cookie) learn the
 * user's email, role and permissions, so the UI can hide what they can't use.
 */
export async function getMe(userId: string, tenantId: string, permissions: string[]) {
  const user = await prisma.staffUser.findFirst({
    where: { id: userId, tenantId },
    include: { role: true },
  });
  if (!user || user.status !== 'ACTIVE') {
    throw ApiError.unauthorized('Account no longer active');
  }
  return {
    id: user.id,
    email: user.email,
    role: user.role.name,
    tenantId,
    propertyId: user.propertyId,
    permissions,
    // Optional modules this hotel has switched on, so the UI can hide the rest.
    modules: await getEnabledModules(tenantId),
  };
}