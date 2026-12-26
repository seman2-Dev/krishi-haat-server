import { pino } from 'pino';

export function createLogger(level: string, stream?: NodeJS.WritableStream) {
  return pino({
    level,
    // Never log credentials or tokens.
    redact: {
      paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["stripe-signature"]', 'res.headers["set-cookie"]'],
      censor: '[redacted]',
    },
  }, stream);
}
export type Logger = ReturnType<typeof createLogger>;
