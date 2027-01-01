-- Remove the unused Google Voice v4 account state machine and the unused
-- primary-address flag.
--
-- Inventory (2027-01-01, after 0.2.68): gv_accounts has no reader. v5 intake
-- accepts a live, enabled address on an enabled domain and ignores account
-- state. is_primary was written as 0 on create; 0.2.68 also read it to refuse
-- deleting a "primary" address. That guard now refuses enabled addresses
-- only. Migration 0028 created gv_accounts; 0029 copied names onto addresses
-- and kept paused addresses disabled. Those historical files stay unchanged.
--
-- Drops only:
--   * partial unique index idx_gv_address_single_primary (it references is_primary)
--   * column gv_device_addresses.is_primary
--   * table gv_accounts (index idx_gv_accounts_state goes with the table)
-- Address rows, domains, messages, and every other table stay in place.
-- No message row and no address row is deleted or rewritten.

DROP INDEX IF EXISTS idx_gv_address_single_primary;

ALTER TABLE gv_device_addresses DROP COLUMN is_primary;

DROP TABLE IF EXISTS gv_accounts;
