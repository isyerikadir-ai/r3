export interface OutgoingEmail {
  to: string;
  subject: string;
  templateKey: "email_verification" | "password_reset" | "email_change" | "support_update";
  actionUrl: string;
  html: string;
  text: string;
}

export interface EmailSendResult {
  sent: boolean;
  provider: "local-preview" | "cloudflare";
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface IEmailProvider {
  send(email: OutgoingEmail): Promise<EmailSendResult>;
}

export type CloudflareEmailMode = "cloudflare-free-restricted" | "cloudflare-paid";

export interface CloudflareEmailProviderOptions {
  binding?: SendEmail | null;
  fromAddress?: string | null;
  fromName?: string;
  mode?: CloudflareEmailMode;
  verifiedRecipients?: string[];
}

/**
 * Cloudflare Email Sending (`send_email` binding) adaptörü.
 * Önemli Free Plan Sınırı:
 * - Workers Free planında yalnızca Cloudflare hesabında doğrulanmış alıcılara gönderim yapılabilir.
 * - Genel müşteri adreslerine doğrulama/şifre sıfırlama e-postası göndermek için Workers Paid veya
 *   ayrı onaylı harici e-posta sağlayıcısı gerekir. Free planda doğrulanmamış alıcıya sessizce
 *   başarılı dönmez; açık hata kodu (`E_CF_FREE_UNVERIFIED_RECIPIENT`) döner.
 * - Güvenlik gereği doğrulama/şifre sıfırlama bağlantılarını ve tokenları loglara ASLA yazmaz.
 */
export class CloudflareEmailProvider implements IEmailProvider {
  private readonly binding: SendEmail | null;
  private readonly fromAddress: string;
  private readonly fromName: string;
  private readonly mode: CloudflareEmailMode;
  private readonly verifiedRecipients: Set<string>;

  constructor(options: CloudflareEmailProviderOptions) {
    this.binding = options.binding ?? null;
    this.fromAddress = options.fromAddress?.trim() || "";
    this.fromName = options.fromName?.trim() || "POK.COM.TR";
    this.mode = options.mode ?? "cloudflare-free-restricted";
    this.verifiedRecipients = new Set(
      (options.verifiedRecipients ?? [])
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    const recipient = email.to.trim().toLowerCase();

    if (!this.binding) {
      return {
        sent: false,
        provider: "cloudflare",
        errorCode: "E_CF_EMAIL_BINDING_MISSING",
        errorMessage: "Cloudflare send_email binding (EMAIL) tanımlı değildir.",
      };
    }

    if (!this.fromAddress || !this.fromAddress.includes("@")) {
      return {
        sent: false,
        provider: "cloudflare",
        errorCode: "E_CF_EMAIL_FROM_NOT_CONFIGURED",
        errorMessage:
          "Gönderen alan adı ve adresi (CLOUDFLARE_EMAIL_FROM) henüz yapılandırılmamıştır.",
      };
    }

    if (this.mode === "cloudflare-free-restricted" && !this.verifiedRecipients.has(recipient)) {
      console.warn(
        `[POK CLOUDFLARE EMAIL] Free plan sınırı nedeniyle gönderim reddedildi | şablon=${email.templateKey} | hata=E_CF_FREE_UNVERIFIED_RECIPIENT`,
      );
      return {
        sent: false,
        provider: "cloudflare",
        errorCode: "E_CF_FREE_UNVERIFIED_RECIPIENT",
        errorMessage:
          "Cloudflare Email Sending Free planı yalnızca hesapta doğrulanmış alıcılara gönderime izin verir; genel müşteri gönderimi için Workers Paid veya harici sağlayıcı gereklidir.",
      };
    }

    try {
      const res = await this.binding.send({
        from: { name: this.fromName, email: this.fromAddress },
        to: [recipient],
        subject: email.subject,
        text: email.text,
        html: email.html,
      });
      console.info(
        `[POK CLOUDFLARE EMAIL] Gönderim tamamlandı | şablon=${email.templateKey} | messageId=${res.messageId ?? "ok"}`,
      );
      return {
        sent: true,
        provider: "cloudflare",
        messageId: res.messageId,
      };
    } catch (err) {
      const code = err instanceof Error ? err.name : "E_CF_EMAIL_SEND_FAILED";
      console.error(
        `[POK CLOUDFLARE EMAIL] Gönderim başarısız | şablon=${email.templateKey} | hata=${code}`,
      );
      return {
        sent: false,
        provider: "cloudflare",
        errorCode: "E_CF_EMAIL_SEND_FAILED",
        errorMessage: "Cloudflare Email Sending üzerinden e-posta iletilemedi.",
      };
    }
  }
}

export class UnavailableEmailProvider implements IEmailProvider {
  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    console.warn(`[POK EMAIL] Sağlayıcı yapılandırılmamış | şablon=${email.templateKey}`);
    return {
      sent: false,
      provider: "cloudflare",
      errorCode: "E_EMAIL_PROVIDER_UNAVAILABLE",
      errorMessage: "Aktif e-posta gönderim sağlayıcısı yapılandırılmamıştır.",
    };
  }
}
