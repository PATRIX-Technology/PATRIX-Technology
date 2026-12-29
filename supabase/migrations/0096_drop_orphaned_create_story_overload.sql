-- ============================================================================
-- 0096_drop_orphaned_create_story_overload.sql
-- Drops a dead create_story() overload left behind across three
-- generations of `create or replace function create_story(...)`.
--
-- Migration 0030 defined create_story with 7 parameters. Migration
-- 0042 added an 8th (`target_bilingual boolean default false`) --
-- since Postgres function identity includes the parameter list, that
-- `create or replace` did not replace 0030's function, it created a
-- SECOND overload alongside it. Migration 0089 then did `create or
-- replace function create_story(...8 params...)`, which correctly
-- replaced 0042's version (adding the pending_approval check), but
-- never touched the orphaned 7-param original from 0030, which is
-- still sitting in the catalog today.
--
-- The app's own call site (src/lib/domain/stories.ts, via
-- supabase.rpc('create_story', {...})) always passes all 8 named
-- parameters including target_bilingual, so PostgREST's named-argument
-- call always resolves unambiguously to the 8-param version -- this
-- has never been a live bug for real traffic. But any caller using
-- positional/unqualified args with only 7 (as several integration
-- tests do, with raw SQL) hits "function create_story(...) is not
-- unique", because the 8th parameter's default value makes a 7-arg
-- call ambiguous between the two overloads.
--
-- The 8-param version (with the pending_approval gate) is the only
-- one that should exist. Drop the orphaned original by its exact old
-- signature.
-- ============================================================================

drop function if exists create_story(
  uuid, uuid, text, app_locale, jsonb, pronoun_type, jsonb
);
