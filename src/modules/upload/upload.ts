import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { createLimiter } from '../../middlewares/rateLimit.js';
import { ApiError } from '../../utils/ApiError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

/** Port to the image host (ImgBB). The API key is server-held; it is sent in the POST body, never in a URL that could be logged. */
export interface ImageHost { isConfigured(): boolean; upload(bytes: Buffer): Promise<string> }

/** Pure: detects jpeg/png/webp by magic bytes. The client-sent mimetype/filename are never trusted. */
export function sniffImage(b: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (b.length >= 12 && b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

export function createImgbbHost(apiKey: string | undefined, fetchImpl: typeof fetch = fetch): ImageHost {
  return {
    isConfigured: () => Boolean(apiKey),
    async upload(bytes) {
      const form = new FormData();
      form.set('key', apiKey ?? '');
      form.set('image', bytes.toString('base64'));
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15_000);
      try {
        const res = await fetchImpl('https://api.imgbb.com/1/upload', { method: 'POST', body: form, signal: ctrl.signal });
        const j = (await res.json().catch(() => null)) as { data?: { url?: string }; success?: boolean } | null;
        const url = j?.data?.url;
        if (!res.ok || !j?.success || typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new ApiError(502, 'UPLOAD_FAILED', 'Image upload failed, please try again');
        return url;
      } catch (e) {
        if (e instanceof ApiError) throw e;
        throw new ApiError(502, 'UPLOAD_FAILED', 'Image upload failed, please try again');
      } finally { clearTimeout(t); }
    },
  };
}

export function createUploadRouter(deps: { mw: AuthMiddlewares; host: ImageHost; limit?: number }): Router {
  const r = Router();
  const mem = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 } }).single('file');
  const parse = (req: Request, res: Response, next: NextFunction) =>
    mem(req, res, (err: unknown) => {
      if (!err) return next();
      const code = (err as { code?: string }).code;
      if (code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'FILE_TOO_LARGE', 'Image must be 2 MB or smaller'));
      return next(new ApiError(400, 'VALIDATION_ERROR', 'Send exactly one image in the "file" field'));
    });
  r.post('/image', deps.mw.verifyToken, deps.mw.verifyAccount, createLimiter({ windowMs: 60_000, limit: deps.limit ?? 10 }), parse, asyncHandler(async (req, res) => {
    if (!deps.host.isConfigured()) throw new ApiError(503, 'UPLOAD_NOT_CONFIGURED', 'Image upload is not configured; paste an https image URL instead');
    const bytes = req.file?.buffer;
    if (!bytes) throw new ApiError(400, 'VALIDATION_ERROR', 'Attach an image in the "file" field');
    if (!sniffImage(bytes)) throw new ApiError(400, 'VALIDATION_ERROR', 'Only JPEG, PNG or WebP images are allowed');
    res.status(201).json({ success: true, url: await deps.host.upload(bytes) });
  }));
  return r;
}
