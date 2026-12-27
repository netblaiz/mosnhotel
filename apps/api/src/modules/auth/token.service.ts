import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { sha256Hex } from '../../utils/crypto';

interface TokenSubject {
  userId: string;
  tenantId: string;
  propertyId: string | null;
  roleId: string;
  permissions: string[];
}

export function signAccessToken(subject: TokenSubject): string {
  const options: jwt.SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  };
  return jwt.sign(
    {
      sub: subject.userId,
      tenantId: subject.tenantId,
      propertyId: subject.propertyId,
      roleId: subject.roleId,
      permissions: subject.permissions,
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    options,
  );
}

/**
 * Issues a new refresh token, stores only its SHA-256 hash in the DB (never
 * the raw token), and returns the raw value to send to the client. This
 * means a DB leak alone cannot be used to impersonate a session.
 */
export async function issueRefreshToken(
  userId: string,
  meta: { userAgent?: string; ipAddress?: string },
): Promise<string> {
  const raw = `${randomUUID()}.${randomUUID()}`; // high-entropy opaque token
  const tokenHash = sha256Hex(raw);
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await prisma.refreshToken.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    },
  });

  return raw;
}

/**
 * Rotates a refresh token: validates the presented raw token against its
 * stored hash, revokes it, and issues a brand-new one. If a token is
 * presented that's already revoked, we treat it as a possible theft/replay
 * and revoke the *entire* token family for that user (OWASP session mgmt
 * best practice — refresh token reuse detection).
 */
export async function rotateRefreshToken(
  rawToken: string,
  meta: { userAgent?: string; ipAddress?: string },
): Promise<{ userId: string; newRawToken: string } | null> {
  const tokenHash = sha256Hex(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });

  if (!existing || existing.expiresAt < new Date()) {
    return null;
  }

  if (existing.revokedAt) {
    // Reuse of a revoked token = likely theft. Nuke all sessions for this user.
    await prisma.refreshToken.updateMany({
      where: { userId: existing.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return null;
  }

  const newRaw = `${randomUUID()}.${randomUUID()}`;
  const newHash = sha256Hex(newRaw);
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await prisma.$transaction([
    prisma.refreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date(), replacedBy: newHash },
    }),
    prisma.refreshToken.create({
      data: {
        userId: existing.userId,
        tokenHash: newHash,
        expiresAt,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
      },
    }),
  ]);

  return { userId: existing.userId, newRawToken: newRaw };
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  const tokenHash = sha256Hex(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration);
  if (!match) return 30 * 24 * 60 * 60 * 1000; // fallback 30d
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return value * multipliers[unit];
}
