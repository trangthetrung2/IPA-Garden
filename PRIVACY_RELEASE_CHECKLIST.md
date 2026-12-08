# Operational privacy and release review — outstanding checks

- Operator name, contact address and email supplied by the operator and added to privacy.html and terms.html. The operator requested publication of policy version 1.0 dated 08/12/2026 and removal of the draft banners. The published notices disclose the current absence of fixed inactivity deletion and the uncertainty around vendor retention/location. Actual region, vendor settings, legal retention schedule and compliance remain to be reviewed. Verify public-facing GitHub/Cloudflare preview settings; no personal data in preview until ready.
- Confirm Google sign-in, authorized domains, Firestore default database and deployed firestore.rules, test two users and account deletion (including partial failure and recent login). Test popup on iOS/PWA and popup blocking.
- Confirm Cloudflare/Azure actual logs, region and retention, audio lifecycle, public endpoint abuse/rate limits, and vendor data processing terms. The default Azure region in code is japaneast; actual environment can override it.
- Check legal obligations under Law 91/2025/QH15 and Decree 356/2025/ND-CP, including processing and international-transfer impact assessments as applicable; determine operator status and exceptions with qualified counsel. Confirm age restrictions, intellectual-property licenses, and any game/service licensing obligations before launch.
- Consent in the current implementation uses local evidence only, not a durable server-side audit trail; implement appropriate versioned proof, withdrawal and request handling before public rollout. Test recording consent, withdrawal, retry and all modes. Browser/third-party requests already sent cannot be recalled. No claim of legal compliance or tested deployment.
- Consider private leaderboard UID exposure, and server-authoritative anti-cheating before any real competition. Review account recovery and shared device local save separation.

- Test first sign-in with populated localStorage, decline, existing cloud save, concurrent first imports on two devices, Firestore unavailable, and later manual restore. No automatic overwrite or upload on background auth restoration.

- Test isolated guest/account scopes, automatic first copy, returning-account cloud load, sign-out restores guest, 15-second autosave, conflicts, reload and shared/multiple tabs. Browser shutdown is best effort. No live tests run yet.

- Test one-time guest transfer: reset only after matching server revision and snapshot, network failure, retry same account, another account attempting while pending, another device winning the create transaction, changed guest data, old guest tabs and reload. Client-only controls do not prevent manual localStorage tampering. Web Locks availability varies; journal fallback is best effort.

- Test automatic leaderboard opt-in, anonymous default, custom nickname, opt-out checkbox, no email in public doc, no writes for unchanged scores, auth changes and conflict-only recovery. Policy v1.1 discloses automatic updates; server-side consent evidence is still outstanding.
