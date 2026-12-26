-- Adds one item to the Go-Live checklist (0075): a critical dependency
-- vulnerability found during the pre-launch security review. `npm audit`
-- reports the pinned next@^14.2.35 line as vulnerable to multiple
-- unauthenticated RCE advisories (GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw
-- -- Image Optimization API via AVIF/SVG), SSRF (GHSA-c4j6-fc7j-m34r,
-- GHSA-p9j2-gv94-2wf4), and several DoS findings. The fix is a two-major-
-- version bump (next@16.5.3), which is real regression risk across the
-- whole app (App Router/Server Actions behavior has changed since 14.x)
-- and needs a dedicated, tested upgrade pass -- not something to force
-- through blind alongside other work. Starts 'pending'.
insert into go_live_checklist_items (id, section, status, completed_at) values
  ('qa_dependency_audit', 'final_qa', 'pending', null)
on conflict (id) do nothing;
