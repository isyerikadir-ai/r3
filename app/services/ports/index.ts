/**
 * Cloudflare bağımsız servis arayüzleri (Port & Adapter deseni).
 * Aşama 1-6 boyunca yerel/mock adaptörler kullanılır; Aşama 7'de
 * Workers, D1, R2, Email Sending ve Turnstile adaptörleri bağlanır.
 */

export type UserRole = "customer" | "support" | "admin";

export interface AuthSession {
  userId: string;
  customerId: string;
  customerCode: string;
  email: string;
  fullName: string;
  role: UserRole;
  isDemo: boolean;
}

export interface IAuthService {
  getCurrentSession(): Promise<AuthSession | null>;
}

export interface EmailMessage {
  to: string;
  subject: string;
  templateKey: string;
  variables: Record<string, string>;
}

export interface IEmailService {
  send(message: EmailMessage): Promise<{ queued: boolean; provider: "mock" | "cloudflare" }>;
}

export interface StoredFileMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAtUtc: string;
  isDemo: boolean;
}

export interface IStorageService {
  listCustomerFiles(customerId: string): Promise<StoredFileMeta[]>;
}

export interface CheckoutResult {
  orderCode: string;
  checkoutUrl: string;
  isDemo: boolean;
}

export interface IPaymentService {
  createCheckoutSession(productSlug: string, customerId: string): Promise<CheckoutResult>;
}
