import { ApiError } from '../../utils/ApiError.js';
import type { BatchRepo } from '../batch/batch.repo.js';
import type { CropListQuery, CropRecord, CropRepo } from './crop.repo.js';
import type { CreateCropInput, UpdateCropInput } from './crop.validation.js';

export function createCropService(deps: { crops: CropRepo; batches: BatchRepo }) {
  const { crops, batches } = deps;

  const mustFind = async (id: string): Promise<CropRecord> => {
    const c = await crops.findById(id);
    if (!c) throw new ApiError(404, 'NOT_FOUND', 'Crop not found');
    return c;
  };

  return {
    listPublic: (q: Omit<CropListQuery, 'status' | 'withBatchCount'>) => crops.list({ ...q, status: 'active' }),
    listAdmin: (q: Omit<CropListQuery, 'withBatchCount'>) => crops.list({ ...q, withBatchCount: true }),

    create: (input: CreateCropInput) =>
      crops.create({
        name: input.name, category: input.category, image: input.image, season: input.season ?? null,
        description: input.description ?? null, isActive: input.isActive ?? true,
      }),

    async update(id: string, input: UpdateCropInput) {
      const before = await mustFind(id);
      const updated = await crops.update(id, input);
      if (!updated) throw new ApiError(404, 'NOT_FOUND', 'Crop not found');
      // Batches carry a copy of the crop name/category (used by search and cards): keep them in step.
      const snapshot = {
        ...(input.name !== undefined && input.name !== before.name ? { cropName: input.name } : {}),
        ...(input.category !== undefined && input.category !== before.category ? { category: input.category } : {}),
      };
      if (Object.keys(snapshot).length) await batches.syncCropSnapshot(id, snapshot);
      return updated;
    },

    async remove(id: string) {
      await mustFind(id);
      const batchCount = await batches.countByCrop(id);
      if (batchCount > 0) {
        throw new ApiError(409, 'CROP_IN_USE', `This crop is used by ${batchCount} batch${batchCount === 1 ? '' : 'es'}. Deactivate it instead of deleting it.`, { batchCount });
      }
      await crops.delete(id);
    },
  };
}
export type CropService = ReturnType<typeof createCropService>;
