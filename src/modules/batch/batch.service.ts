import { ApiError } from '../../utils/ApiError.js';
import { isHarvestDateAllowedForNewBatch } from '../../utils/dhakaDate.js';
import type { BatchStatus } from '../../config/constants.js';
import type { CropRepo } from '../crop/crop.repo.js';
import type { AppUser } from '../user/user.repo.js';
import type { BatchRecord, BatchRepo, EditPatch } from './batch.repo.js';
import { canTransition } from './batch.rules.js';
import type { BatchListInput } from './batch.query.js';

type CreateInput = { cropId: string; title: string; description: string; image: string; district: string; harvestDate: Date; totalKg: number; pricePerKg: number; minOrderKg: number; deliveryCharge: number };

const HARVEST_MSG = 'harvestDate must be after today (Asia/Dhaka)';
const harvestError = () => new ApiError(400, 'VALIDATION_ERROR', 'Invalid request data', [{ path: 'harvestDate', message: HARVEST_MSG }]);

export function createBatchService(deps: { batches: BatchRepo; crops: CropRepo; now?: () => Date }) {
  const { batches, crops } = deps;
  const now = () => (deps.now ? deps.now() : new Date());

  const mustFind = async (id: string): Promise<BatchRecord> => {
    const b = await batches.findById(id);
    if (!b) throw new ApiError(404, 'NOT_FOUND', 'Batch not found');
    return b;
  };
  /** Ownership comes from the verified account, never the request. Non-owner = 403 (batch existence is public). */
  const mustOwn = (b: BatchRecord, account: AppUser) => {
    if (b.operatorEmail !== account.email) throw new ApiError(403, 'FORBIDDEN', 'You can only manage your own batches');
  };

  return {
    async create(account: AppUser, input: CreateInput): Promise<BatchRecord> {
      if (!isHarvestDateAllowedForNewBatch(input.harvestDate, now())) throw harvestError();
      const crop = await crops.findById(input.cropId);
      if (!crop) throw new ApiError(400, 'INVALID_CROP', 'Selected crop does not exist');
      if (!crop.isActive) throw new ApiError(400, 'CROP_INACTIVE', 'Selected crop is not active');
      if (!account.farmName) throw new ApiError(400, 'FARM_NAME_REQUIRED', 'Add your farm name in your profile before creating a batch');
      return batches.create({
        ...input, cropName: crop.name, category: crop.category,
        operatorName: account.name, operatorEmail: account.email, farmName: account.farmName,
      });
    },

    async update(account: AppUser, id: string, patch: EditPatch): Promise<BatchRecord> {
      const current = await mustFind(id);
      mustOwn(current, account);
      if (current.status !== 'open') throw new ApiError(409, 'BATCH_NOT_EDITABLE', 'Only open batches can be edited');
      if (patch.harvestDate && patch.harvestDate.getTime() !== current.harvestDate.getTime() && !isHarvestDateAllowedForNewBatch(patch.harvestDate, now())) {
        throw harvestError();
      }
      const effTotal = patch.totalKg ?? current.totalKg;
      if ((patch.minOrderKg ?? current.minOrderKg) > effTotal) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request data', [{ path: 'minOrderKg', message: 'minOrderKg cannot exceed totalKg' }]);
      }
      const res = await batches.applyEdit(id, patch);
      switch (res.result) {
        case 'ok': return res.batch;
        case 'not_found': throw new ApiError(404, 'NOT_FOUND', 'Batch not found');
        case 'not_open': throw new ApiError(409, 'BATCH_NOT_EDITABLE', 'Only open batches can be edited');
        case 'below_sold': throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request data', [{ path: 'totalKg', message: `totalKg cannot be below the ${res.soldKg} kg already sold`, soldKg: res.soldKg }]);
        case 'min_exceeds_total': throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request data', [{ path: 'minOrderKg', message: 'minOrderKg cannot exceed totalKg' }]);
      }
    },

    async remove(account: AppUser, id: string): Promise<void> {
      mustOwn(await mustFind(id), account);
      const out = await batches.deleteIfAllowed(id);
      if (out === 'not_found') throw new ApiError(404, 'NOT_FOUND', 'Batch not found');
      if (out === 'blocked') throw new ApiError(409, 'BATCH_HAS_CONFIRMED_ORDERS', 'This batch has confirmed orders and cannot be deleted. Cancel the batch instead.');
    },

    async changeStatus(account: AppUser, id: string, to: Exclude<BatchStatus, 'open'>) {
      const current = await mustFind(id);
      mustOwn(current, account);
      if (!canTransition(current.status, to)) {
        throw new ApiError(409, 'INVALID_STATUS_TRANSITION', `A ${current.status} batch cannot change to ${to}`);
      }
      const res = await batches.setStatus(id, current.status, to);
      // Lost a race (someone else changed the status between the read and the conditional update).
      if (!res.ok) throw new ApiError(409, 'INVALID_STATUS_TRANSITION', 'The batch status changed in the meantime. Reload and try again.');
      return res;
    },

    async get(id: string): Promise<BatchRecord> {
      return mustFind(id);
    },
    listPublic: (q: Omit<BatchListInput, 'status' | 'operatorEmail' | 'now'>) => batches.list({ ...q, status: 'open', now: now() }),
    listForOperator: (email: string, q: Omit<BatchListInput, 'operatorEmail' | 'now' | 'sort'>) => batches.list({ ...q, operatorEmail: email, sort: 'latest', now: now() }),
    listForAdmin: (q: Omit<BatchListInput, 'operatorEmail' | 'now' | 'sort'>) => batches.list({ ...q, sort: 'latest', now: now() }),
    now,
  };
}
export type BatchService = ReturnType<typeof createBatchService>;
