-- Adds 'pending_approval' to subscription_status -- a nursery tenant now
-- starts here instead of 'trialing' (migration 0089 changes create_tenant
-- to use it), with zero access until the founder manually activates them
-- from /owner/subscriptions/nursery. See docs/DECISIONS.md "Nursery
-- sign-up requires manual approval before any access".
--
-- Kept in its own migration/transaction, used by nothing else here:
-- Postgres won't let a freshly-added enum value be referenced by a
-- statement in the same transaction that added it.
alter type subscription_status add value 'pending_approval';
