import { pino } from 'pino';

export function createLogger(level: string) {
  return pino({
    level,
    // Never log credentials or tokens.
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      censor: '[redacted]',
    },
  });
}
export type Logger = ReturnType<typeof createLogger>;
