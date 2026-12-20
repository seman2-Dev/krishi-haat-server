import type { CropRecord } from './crop.repo.js';

export const cropView = (c: CropRecord) => ({
  id: c.id, name: c.name, category: c.category, image: c.image, season: c.season ?? null, description: c.description ?? null,
  isActive: c.isActive, createdAt: c.createdAt, ...(c.batchCount !== undefined ? { batchCount: c.batchCount } : {}),
});
