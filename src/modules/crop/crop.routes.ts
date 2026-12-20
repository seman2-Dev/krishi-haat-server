import { Router } from 'express';
import type { AuthMiddlewares } from '../../middlewares/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { parseId, totalPages } from '../../utils/http.js';
import { cropView } from './crop.view.js';
import type { CropService } from './crop.service.js';
import { adminCropQuerySchema, createCropSchema, publicCropQuerySchema, updateCropSchema } from './crop.validation.js';

export function createCropRouter(deps: { mw: AuthMiddlewares; svc: CropService }): Router {
  const { mw, svc } = deps;
  const r = Router();
  const admin = [mw.verifyToken, mw.verifyAdmin];

  r.get('/crops', asyncHandler(async (req, res) => {
    const q = publicCropQuerySchema.parse(req.query);
    const { items, total } = await svc.listPublic(q);
    res.json({ success: true, crops: items.map(cropView), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.get('/admin/crops', ...admin, asyncHandler(async (req, res) => {
    const q = adminCropQuerySchema.parse(req.query);
    const { items, total } = await svc.listAdmin(q);
    res.json({ success: true, crops: items.map(cropView), total, page: q.page, limit: q.limit, totalPages: totalPages(total, q.limit) });
  }));

  r.post('/crops', ...admin, asyncHandler(async (req, res) => {
    const crop = await svc.create(createCropSchema.parse(req.body ?? {}));
    res.status(201).json({ success: true, crop: cropView(crop) });
  }));

  r.patch('/crops/:id', ...admin, asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const crop = await svc.update(id, updateCropSchema.parse(req.body ?? {}));
    res.json({ success: true, crop: cropView(crop) });
  }));

  r.delete('/crops/:id', ...admin, asyncHandler(async (req, res) => {
    await svc.remove(parseId(req.params.id));
    res.json({ success: true });
  }));

  return r;
}
