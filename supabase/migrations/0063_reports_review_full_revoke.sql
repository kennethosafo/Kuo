-- Tighten 0062's broad "grant on all tables" for authenticated: it
-- re-opened INSERT/UPDATE/DELETE on reports_review (0062 only
-- re-revoked SELECT specifically, matching what 0061 had originally
-- closed). Not currently exploitable — reports_review joins multiple
-- tables, so it isn't an auto-updatable view and Postgres rejects any
-- actual insert/update/delete attempt through it regardless of grant —
-- but authenticated should hold none of these privileges on an
-- admin-only view at all, on principle and in case that view
-- definition ever changes to become simple/updatable later.
revoke all privileges on public.reports_review from authenticated;
