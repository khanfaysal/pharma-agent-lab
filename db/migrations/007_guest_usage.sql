-- =====================================================================
-- Daily question count for visitors who are not signed in.
--
-- In the database rather than in memory because the API host restarts often,
-- and each restart would hand everyone a fresh allowance. `who` is a hash that
-- changes daily; no address is stored, and old rows are deleted.
-- =====================================================================
CREATE TABLE guest_usage (
  day   date NOT NULL,
  who   char(64) NOT NULL,
  used  integer NOT NULL,
  PRIMARY KEY (day, who)
);
