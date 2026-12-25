BEGIN TRANSACTION;

UPDATE auth.users
SET raw_app_meta_data = jsonb_set(
  COALESCE(raw_app_meta_data, '{}'::jsonb),
  '{role}',
  to_jsonb('admin_general')
)
WHERE id = '673e4da6-ac75-4366-a900-d536197dec2f'
AND email = 'admin.general@cda.test';

UPDATE auth.users
SET raw_app_meta_data = jsonb_set(
  COALESCE(raw_app_meta_data, '{}'::jsonb),
  '{role}',
  to_jsonb('admin_socios')
)
WHERE id = '3a817043-9303-4d19-980c-3ee36a694017'
AND email = 'admin.socios@cda.test';

UPDATE auth.users
SET raw_app_meta_data = jsonb_set(
  COALESCE(raw_app_meta_data, '{}'::jsonb),
  '{role}',
  to_jsonb('admin_contenido')
)
WHERE id = 'b3227689-e308-49a6-8bb6-2dc1509a3a2c'
AND email = 'admin.contenido@cda.test';

COMMIT;