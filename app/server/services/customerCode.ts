import type { IDatabaseAdapter, TokenConsumeStatus } from "~/server/db/ports";

export type { TokenConsumeStatus };

export function assignCustomerCodeAtomic(
  adapter: IDatabaseAdapter,
  userId: string,
): Promise<string> {
  return adapter.assignCustomerCode(userId);
}

export function storeEmailVerificationTokenHash(
  adapter: IDatabaseAdapter,
  rawToken: string,
  userId: string,
  expiresInSeconds: number,
): Promise<void> {
  return adapter.storeEmailVerificationTokenHash(rawToken, userId, expiresInSeconds);
}

export function consumeEmailVerificationTokenHash(
  adapter: IDatabaseAdapter,
  rawToken: string,
): Promise<{ status: TokenConsumeStatus; userId?: string }> {
  return adapter.consumeEmailVerificationTokenHash(rawToken);
}
