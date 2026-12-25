-- Explicit Data API privileges. Older Supabase projects grant these by default;
-- newer ones may not, and then every query from the app fails with "permission
-- denied". Row Level Security is enabled on every table (0001-0008), so these
-- grants open nothing by themselves: the policies still decide which rows each
-- role can read or change, and tables without a write policy stay read-only.
-- Function EXECUTE rights are granted per function in each migration.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant select on all tables in schema public to anon;

grant usage, select on all sequences in schema public to authenticated, service_role;
