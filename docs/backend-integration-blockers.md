# Social backend and Evolution: draft handoff

No migration has been applied to a hosted project, and no production deployment
is intended. Evolution remains disconnected.

The complete requirement inventory, phased delivery gates and inaccessible
Notion sources are recorded in [the product blueprint](cyberlink-blueprint.md).
The discovery pilot migration/function and owner controls are implemented but
live collection remains disabled; see the blueprint for server configuration,
publisher permission, DNS/egress and staging requirements.

## What exists

- Sign-in uses Supabase Auth. The home composer inserts into `posts`, and the
  home and profile feeds query those rows. This has not been verified against
  an authorized two-account test project or through a browser reload.
- Comments use replies in `posts`; likes, reposts and follows use their own
  tables. Messaging uses `dm_*` tables and `send-direct-message`. These paths
  and moderation still need end-to-end authorization and persistence tests.
- Demo posts are marked in `PostCard`; other screens and notification paths
  have not been comprehensively audited.
- The standalone app and `/terminal` remain unchanged.

## Private-content implementation

The forward migration `20261205060000_private_social_content.sql` enforces the
existing private-account setting on posts, replies, reactions and profile
media. `profile_viewer_grants` grants account-wide access only through author
approval. `private_follow_requests` and the idempotent `approve_private_follow`
RPC support request-once/approve-once; deleting the grant revokes access.
Ordinary follows and purchases do not approve a private viewer.

Both `post-media` and `paid-media` become private without deleting objects or
changing stored references. Legacy public URLs are resolved as storage paths.
The `social-media` Edge function verifies user tokens, checks the same
caller-scoped visibility helper, and issues only 60-second signed URLs.
Anonymous users can sign public content, never private content. Direct browser
Storage reads/signing are denied to prevent arbitrary long-lived tokens.
Uploads store bucket/path references, not public URLs, and shared avatar,
profile-media and post renderers renew links before expiry. Cached links are
discarded on account changes. Revocation denies new signatures immediately;
previously issued links remain bearer capabilities until their expiry.

## Release blockers and evidence limits

- Deploy the privacy migration and `social-media` function together in an
  authorized staging environment before releasing the updated UI. Existing
  server variables `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
  `SUPABASE_SERVICE_ROLE_KEY` are required; none belongs in the browser.
- Previously downloaded or externally cached public media cannot be recalled.
  Verify old public URLs are denied at the storage origin and arrange cache
  invalidation with the storage provider before treating historical uploads as
  private. Existing external image URLs are not rehosted by this change.
- `moderate-content` checks for the presence of an authorization header but
  does not verify the caller before using a service-role client. Its failure
  fallback also treats an unparseable moderation result as safe. Moderator
  authorization and fail-closed behavior require correction and tests.
- Post creation and media attachment are separate operations. A partial
  failure can leave a post or uploaded files behind and retrying can duplicate
  content. A transactional/idempotent publishing design and recovery path are
  still needed.
- `supabase/tests/private_social_content.sql` exercises the real privacy
  migration and relevant earlier migrations with synthetic identities in
  disposable PostgreSQL, including anonymous/stranger denial, cross-account
  writes, approval, revocation and storage-alias bypass. The signed URL expiry
  test uses a cryptographically signed local fixture. Neither is a live
  Supabase Auth/Storage HTTP round-trip or a full-history migration rehearsal.
- Run the full migration history and test anonymous, owner, other-account,
  private-media and moderator access against an authorized disposable Supabase
  environment before release. No such environment or test accounts were
  supplied for this work.

## Evolution: disconnected

No authoritative Evolution contract, staging counterpart or target service
was found in this repository; a repository-name search in the accessible
OMERTA-ROW organization returned no Evolution match. The exact endpoint paths,
staging URL/environment, request and response schemas, credential provisioning
and rotation mechanism, and counterpart implementation are therefore unknown.
No endpoint, credential name or connection status is invented here.

The Evolution owner must supply the contract and staging target, implement the
counterpart and provision a dedicated revocable credential limited to the
agreed service-identity, health and integration-status endpoints. The response
must exclude private posts, messages, raw account data and credentials. Only a
successful authenticated staging round-trip can establish connected status.
Until then no Evolution connection is configured or claimed.
