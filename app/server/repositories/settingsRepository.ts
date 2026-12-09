import { eq } from "drizzle-orm";
import type { AppDatabase } from "~/server/db/ports";
import { systemSettings, type AppRoleCode } from "~/server/db/schema";
import { recordAuditLog } from "~/server/services/security";

export interface SystemSettingsState {
  siteName: string;
  siteDescription: string;
  contactEmail: string;
  whatsappBusinessNumber: string;
  workingHoursNote: string;
  officialHolidaysNote: string;
  baseSupportMinutes: number;
  appointmentDurationMin: 30 | 60;
  defaultCurrency: string;
  packagesVisible: boolean;
  maintenanceMode: boolean;
}

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsState = {
  siteName: "POK.COM.TR",
  siteDescription: "",
  contactEmail: "",
  whatsappBusinessNumber: "",
  workingHoursNote: "",
  officialHolidaysNote: "",
  baseSupportMinutes: 120,
  appointmentDurationMin: 30,
  defaultCurrency: "TRY",
  packagesVisible: true,
  maintenanceMode: false,
};

const ALLOWED_KEYS = new Set<keyof SystemSettingsState>(
  Object.keys(DEFAULT_SYSTEM_SETTINGS) as Array<keyof SystemSettingsState>,
);

const PUBLIC_KEYS = new Set<keyof SystemSettingsState>([
  "siteName",
  "siteDescription",
  "packagesVisible",
  "maintenanceMode",
  "defaultCurrency",
]);

export async function getSystemSettings(db: AppDatabase): Promise<SystemSettingsState> {
  const rows = await db.select().from(systemSettings);
  const result: SystemSettingsState = { ...DEFAULT_SYSTEM_SETTINGS };
  const record = result as unknown as Record<string, unknown>;

  for (const row of rows) {
    if (ALLOWED_KEYS.has(row.key as keyof SystemSettingsState)) {
      try {
        record[row.key] = JSON.parse(row.valueJson);
      } catch {
        // Geçersiz JSON varsa varsayılan korunur
      }
    }
  }
  return result;
}

export async function updateSystemSettings(
  db: AppDatabase,
  patch: Partial<SystemSettingsState>,
  actor: { userId: string; role: AppRoleCode; request?: Request },
) {
  const now = new Date();
  const changedKeys: string[] = [];

  for (const [key, value] of Object.entries(patch)) {
    if (!ALLOWED_KEYS.has(key as keyof SystemSettingsState)) continue;
    const serialized = JSON.stringify(value);
    const isPublic = PUBLIC_KEYS.has(key as keyof SystemSettingsState);

    const [existing] = await db
      .select()
      .from(systemSettings)
      .where(eq(systemSettings.key, key))
      .limit(1);

    if (existing) {
      await db
        .update(systemSettings)
        .set({
          valueJson: serialized,
          isPublic,
          updatedByUserId: actor.userId,
          updatedAt: now,
        })
        .where(eq(systemSettings.key, key));
    } else {
      await db.insert(systemSettings).values({
        key,
        valueJson: serialized,
        isPublic,
        updatedByUserId: actor.userId,
        updatedAt: now,
      });
    }
    changedKeys.push(key);
  }

  await recordAuditLog(db, {
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "SYSTEM_SETTINGS_UPDATED",
    targetType: "system_settings",
    targetId: "global",
    description: `Güncellenen ayarlar: ${changedKeys.join(", ") || "yok"}`,
    details: { changedKeys },
    request: actor.request,
  });
}
