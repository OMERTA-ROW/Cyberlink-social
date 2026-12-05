# Social backend and Evolution: draft handoff

This is not a completed backend integration or a security audit. No migration
has been applied to a hosted project, and no production deployment is intended.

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

## Release blockers

- The private-account setting does not currently enforce its former promise:
  the `posts` SELECT policy exposes free posts regardless of
  `profiles.is_private`, and the `post-media` bucket is public. There is no
  approved-follower mechanism in the migrations inspected. Private access
  requires a reviewed approval model, consistent post/reply/interaction RLS,
  private storage and a safe transition for existing public URLs. This change
  warns users but does not make existing content private.
- `moderate-content` checks for the presence of an authorization header but
  does not verify the caller before using a service-role client. Its failure
  fallback also treats an unparseable moderation result as safe. Moderator
  authorization and fail-closed behavior require correction and tests.
- Post creation and media attachment are separate operations. A partial
  failure can leave a post or uploaded files behind and retrying can duplicate
  content. A transactional/idempotent publishing design and recovery path are
  still needed.
- The new ranked-feed migration only makes that RPC respect existing post RLS;
  it does not repair the underlying privacy rules. The isolated SQL fixture
  tests the privilege change using a simplified policy, not the full Supabase
  schema or storage API.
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
