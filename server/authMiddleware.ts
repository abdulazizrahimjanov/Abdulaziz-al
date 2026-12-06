import type { NextFunction, Request, Response } from 'express';
import { verifyOwnerSessionToken } from './ownerAuth';
import { rateLimiter } from './rateLimiter';

export interface AuthenticatedRequest extends Request {
  uid?: string;
  username?: string;
  emailVerified?: boolean;
}

export async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: "Avtorizatsiya talab qilinadi. Iltimos, login va parol bilan kiring.",
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: "Sessiya tokeni bo'sh." });
    return;
  }

  const session = verifyOwnerSessionToken(token);
  if (!session) {
    res.status(401).json({
      error: "Sessiya muddati tugagan yoki yaroqsiz. Qayta kiring.",
    });
    return;
  }

  req.uid = session.uid;
  req.username = session.username;
  req.emailVerified = true;

  const rate = rateLimiter.check(`api:${session.uid}`, 180, 60_000);
  if (!rate.allowed) {
    res.status(429).json({
      error: `So'rovlar limiti oshdi. ${rate.retryAfterSec} soniyadan keyin qayta urining.`,
    });
    return;
  }

  next();
}
