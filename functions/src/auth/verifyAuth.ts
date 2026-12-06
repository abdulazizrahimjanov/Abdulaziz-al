import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

export interface VerifiedCaller {
  uid: string;
  email: string;
}

const rateBuckets = new Map<string, number[]>();

export function assertAuthenticated(request: CallableRequest): VerifiedCaller {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'Tizimga kirish talab qilinadi.');
  }
  if (request.auth.token.email_verified !== true) {
    throw new HttpsError('permission-denied', 'Email manzilingizni tasdiqlang.');
  }
  enforceRateLimit(request.auth.uid, 60, 60_000);
  return {
    uid: request.auth.uid,
    email: String(request.auth.token.email || ''),
  };
}

export function enforceRateLimit(uid: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const hits = (rateBuckets.get(uid) ?? []).filter((t) => t > now - windowMs);
  if (hits.length >= limit) {
    throw new HttpsError('resource-exhausted', "So'rovlar limiti oshdi. Birozdan so'ng urining.");
  }
  hits.push(now);
  rateBuckets.set(uid, hits);
}
