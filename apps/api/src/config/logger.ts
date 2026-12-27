import pino from 'pino';
import { env, isProduction } from './env';

// OWASP A09: structured logging, and explicit redaction of sensitive fields
// so PII/secrets never land in log aggregators (Sentry/CloudWatch/etc.).
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'password',
      'passwordHash',
      'token',
      'accessToken',
      'refreshToken',
      'idDocumentNumber',
      'idDocumentNumberEnc',
      'dateOfBirthEnc',
      'mfaSecretEnc',
      '*.password',
      '*.passwordHash',
    ],
    censor: '[REDACTED]',
  },
  transport: isProduction
    ? undefined
    : {
        target: 'pino-pretty',
        options: { colorize: true, translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
      },
});
