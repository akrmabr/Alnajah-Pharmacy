import { db, getPharmacyId } from './db';
import { now, uid } from '../utils/ids';

export async function audit(userId: string, action: string, entity: string, entityId?: string, details?: unknown) {
  await db.audit_logs.add({
    id: uid('audit'),
    pharmacy_id: getPharmacyId(),
    created_at: now(),
    updated_at: now(),
    timestamp: now(),
    user_id: userId,
    action,
    entity,
    entity_id: entityId,
    details: typeof details === 'string' ? details : JSON.stringify(details ?? {}),
  });
}
