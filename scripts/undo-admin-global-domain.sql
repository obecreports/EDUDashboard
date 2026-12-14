-- Undo admin / super_admin nationwide domain sentinel (*)
-- Restores empty province/district arrays (same as UAT seed defaults).

-- Preview
SELECT id, email, full_name, role, assigned_provinces, assigned_districts
FROM public.user_profiles
WHERE role IN ('admin', 'super_admin')
ORDER BY role, email;

-- Undo
UPDATE public.user_profiles
SET
  assigned_provinces = ARRAY[]::text[],
  assigned_districts = ARRAY[]::text[]
WHERE role IN ('admin', 'super_admin');

-- Confirm
SELECT id, email, role, assigned_provinces, assigned_districts
FROM public.user_profiles
WHERE role IN ('admin', 'super_admin');
