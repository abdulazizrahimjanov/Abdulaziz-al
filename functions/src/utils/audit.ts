import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export async function writeAuditEvent(params: {
  uid: string;
  actionType: string;
  target: string;
  details?: string;
}): Promise<void> {
  const db = getFirestore();
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.doc(`users/${params.uid}/actionLogs/${id}`).set({
    id,
    uid: params.uid,
    deviceId: 'cloud_function',
    actionType: params.actionType,
    target: params.target.slice(0, 240),
    requiresConfirmation: false,
    approved: true,
    status: 'executed',
    ...(params.details ? { details: params.details.slice(0, 1000) } : {}),
    createdAt: FieldValue.serverTimestamp(),
  });
}
