-- The one settings row always exists. It starts blank: `fillClinicSettings` puts in the
-- values of clinic.config.ts, and the owner edits it in Settings.
INSERT INTO "clinic_settings" ("id", "clinic_name", "address", "phone", "pharmacy_name", "uhid_prefix", "receipt_footer")
VALUES (1, '', '', '', '', '', '')
ON CONFLICT ("id") DO NOTHING;
