import cors from 'cors';

/** Exact-match allow-list. No wildcards (credentials are enabled). Requests without an Origin (curl, server-to-server, SSLCommerz) are not CORS requests and pass. */
export function createCors(allowedOrigins: string[]) {
  const allowed = new Set(allowedOrigins);
  return cors({
    origin(origin, cb) {
      if (!origin || allowed.has(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  });
}
