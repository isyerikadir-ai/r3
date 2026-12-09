import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface OutgoingEmail {
  to: string;
  subject: string;
  templateKey: "email_verification" | "password_reset" | "email_change";
  actionUrl: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  sent: boolean;
  provider: "local-preview" | "cloudflare";
  messageId?: string;
  errorCode?: string;
}

export interface IEmailProvider {
  send(email: OutgoingEmail): Promise<EmailSendResult>;
}

export interface DevEmailEntry {
  id: string;
  to: string;
  subject: string;
  templateKey: OutgoingEmail["templateKey"];
  actionUrl: string;
  text: string;
  sentAtIso: string;
}

const DEFAULT_OUTBOX_FILE = resolve(process.cwd(), ".local-mail/outbox.json");

/**
 * Yerel geliştirme e-posta önizleme adaptörü.
 * Not: Token veya bağlantı asla production API yanıtlarında ya da normal UI ekranlarında dönülmez;
 * yalnızca yerel sunucu geliştirme günlüğüne ve test/önizleme deposuna kaydedilir.
 * Aşama 7'de Cloudflare Email Sending (Paid / harici sağlayıcı) ile değiştirilebilir.
 */
export class LocalPreviewEmailProvider implements IEmailProvider {
  private readonly outboxFile: string | null;
  private readonly entries: DevEmailEntry[] = [];
  private shouldFail = false;

  constructor(options?: { outboxFile?: string | null }) {
    this.outboxFile = options?.outboxFile === undefined ? DEFAULT_OUTBOX_FILE : options.outboxFile;
  }

  setSimulateFailure(fail: boolean) {
    this.shouldFail = fail;
  }

  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    if (this.shouldFail) {
      return {
        sent: false,
        provider: "local-preview",
        errorCode: "E_LOCAL_SIMULATED_SEND_FAILURE",
      };
    }

    const entry: DevEmailEntry = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      to: email.to,
      subject: email.subject,
      templateKey: email.templateKey,
      actionUrl: email.actionUrl,
      text: email.text,
      sentAtIso: new Date().toISOString(),
    };

    this.entries.push(entry);

    if (this.outboxFile) {
      mkdirSync(dirname(this.outboxFile), { recursive: true });
      let existing: DevEmailEntry[];
      try {
        existing = JSON.parse(readFileSync(this.outboxFile, "utf8")) as DevEmailEntry[];
      } catch {
        existing = [];
      }
      const next = [...existing.slice(-49), entry];
      writeFileSync(this.outboxFile, JSON.stringify(next, null, 2), "utf8");
    }

    if (process.env.NODE_ENV !== "production" && process.env.VITEST !== "true") {
      console.info(
        `[POK DEV E-POSTA ÖNİZLEME] Kime: ${entry.to} | Konu: ${entry.subject} | Bağlantı: ${entry.actionUrl}`,
      );
    }

    return {
      sent: true,
      provider: "local-preview",
      messageId: entry.id,
    };
  }

  getSentEmails(): DevEmailEntry[] {
    return [...this.entries];
  }

  clear() {
    this.entries.length = 0;
  }
}

let globalEmailProvider: LocalPreviewEmailProvider | null = null;

export function getLocalEmailProvider(): LocalPreviewEmailProvider {
  if (!globalEmailProvider) {
    globalEmailProvider = new LocalPreviewEmailProvider();
  }
  return globalEmailProvider;
}
