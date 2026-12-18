-- YALNIZ TEST: supabase_vault eklentisinin taklidi (şifreleme yok).
CREATE SCHEMA IF NOT EXISTS vault;
CREATE TABLE IF NOT EXISTS vault.secrets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE, secret TEXT, description TEXT);
CREATE OR REPLACE FUNCTION vault.create_secret(new_secret TEXT, new_name TEXT, new_description TEXT DEFAULT '')
RETURNS UUID LANGUAGE sql AS $$ INSERT INTO vault.secrets(name, secret, description) VALUES (new_name, new_secret, new_description) RETURNING id $$;
CREATE OR REPLACE FUNCTION vault.update_secret(secret_id UUID, new_secret TEXT)
RETURNS VOID LANGUAGE sql AS $$ UPDATE vault.secrets SET secret = new_secret WHERE id = secret_id $$;
CREATE OR REPLACE VIEW vault.decrypted_secrets AS SELECT id, name, secret AS decrypted_secret FROM vault.secrets;
