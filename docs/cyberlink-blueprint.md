# CyberLink product blueprint and delivery gates

## Source of truth and evidence

The owner's latest product blueprint is authoritative. The following Notion
pages could not be read in full: HTTP retrieval returned the Notion application
shell, and the browser required sign-in for each of the four pages.
No older connector/build status from those pages is treated as verified.

- [Vision & Concept](https://app.notion.com/p/3cec1161030681bcb656ebb8dfb4fcc7)
- [Cross-Platform Login and Integration Issue](https://app.notion.com/p/3fdc116103068163ab8fe77c93507f89)
- [Live Data Connection Checklist](https://app.notion.com/p/3d9c11610306812f9cc2c21359efedc5)
- [Social Media Monetization](https://app.notion.com/p/3d9c1161030681648f4ec475a1faec8a)

**Implemented** below means code exists, not a live deployment. **Local fixture**
means synthetic, disposable tests, never a provider or hosted-storage round-trip.
**Blocked** identifies a missing contract, authorized environment, permission,
credential, owner decision or release prerequisite. None of the broad roadmap is
declared complete by the current draft PR.

## Non-negotiable product decisions

- CyberLink remains a standalone social network with its own sign-in and
  `/terminal`, and also grows into a cross-platform dashboard. Linking an outside
  account must not replace CyberLink authentication.
- Preserve `AppShell`'s current desktop columns, center-column scroll host,
  mobile navigation, rich profiles and threaded conversations. Preserve the
  space identity, shared solar-system/Voyage scenes, spacecraft/planet/wormhole
  concepts, reduced-motion and quality gates; do not replace the interface.
- **Option A:** a private account's posts/media start author-only. The author
  explicitly approves individual viewers once through private follow requests;
  account-wide grants persist until revoked. Ordinary/self follows and payments
  never create private access. This is not a new per-post paid-access model.
- **Snipe is cosmetic only:** temporary crack overlay, no account suspension,
  account-access restriction, publishing restriction or lasting penalty. Creator
  early clear versus natural expiry is preserved. Pricing and paid repair remain
  owner decisions, not permission to activate charging.
- Production migrations, deployments, live imports/publishing/payments, and
  merging require owner review. A configuration card is not evidence of a working
  connection.

## Phases and acceptance gates

| Phase | Reviewable outcome | Status / required gate |
| --- | --- | --- |
| 1 - Native foundation | Persistent identity/posts/profiles, Option A, private storage, moderator authorization | Privacy implemented and local-fixture tested; full Supabase migration/Auth/Storage and two-account UI rehearsal blocked |
| 2 - Feed/discovery pilot | Home/Following/Discover, stable paging/back navigation, attributed permitted imports, source controls | Implementation in this PR; live importer disabled. Local tests/preview must be distinguished from staging |
| 3 - First external account | One owner-selected official provider, independently verified capabilities | Existing connector framework; no authorized staging account or first-provider choice supplied |
| 3 - Scoped Evolution | Identity/health/status only, scoped credential, real staging handshake | Disconnected: authoritative contract, target and counterpart unavailable |
| 4 - Creator experiences | Streaming, Studio imports, source-aware inbox/publishing/analytics/earnings | Existing modules; provider permission and media infrastructure gates below |
| 5 - Monetization/commerce | Gifts/subscriptions, accounting, checkout, inventory/order fulfillment | Existing candidates; settlement/refund/payout decisions and payment rehearsal required |
| 6 - Wider dashboard | Markets/wallets, mining/AI bucks/on-chain/trading pools, Goliath expansion | Read-only evidence first; operational, financial and owner approvals before activation |

## 1. Native social inventory

| Requirement / journey | Existing implementation | Verification and remaining work |
| --- | --- | --- |
| Join/sign-in/recovery | `src/pages/Auth.tsx`, `AuthCallback.tsx`, Supabase client, `/auth/callback` | Existing Auth flow; authorized two-account/mobile redirect and reload session tests required |
| Own/other profiles and dashboards | `Profile.tsx`, `UserProfile.tsx`, `Dashboard.tsx`, profile components | Persistent queries exist; audit every account-scoped dashboard and error/empty state, no synthetic live figures |
| Home, Following, Discover | `SocialFeed.tsx`, `src/lib/social.ts`, `feedNavigation.ts` | Home prioritizes own/followed native posts with at most three sparse discovery cards; Following excludes self-only injection; Discover includes public native content and imports |
| Natural post/navigation journey | `PostCard.tsx`, `Thread.tsx`, `AppShell.tsx` | Stable timestamp+ID paging, ID deduplication, keyboard opening, mobile spacing, actual clipboard/share failures, delayed center-scroll restoration. Return snapshots contain IDs, not private post bodies; RLS and following membership are rechecked. Refresh explicitly loads new posts/follows |
| Post persistence and media publishing | `PostComposer.tsx`, `CreatePostDialog.tsx`, `posts`, `post_media` | Public persistence checked in disposable SQL. Upload/attachment and post insertion still need transactional/idempotent recovery; partial native media publishing can leave objects/posts behind |
| Threaded replies/direct links | `Thread.tsx`, `src/lib/social.ts`, post-parent RLS helper | Private ancestor visibility enforced; cycles/depth fail closed. Real UI thread/reply/return test required |
| Reactions/reposts/follows | `PostCard.tsx`, `FollowButton.tsx`, likes/reposts/followers tables | Existing optimistic actions with server policies; complete cross-account interaction/moderation rehearsal remains |
| Private requests/approval/revocation | `PrivateAccessControls.tsx`, `Security.tsx`, `profile_viewer_grants`, `private_follow_requests`, `approve_private_follow` | Local SQL proves stranger/anonymous denial, approval idempotency and revocation; ordinary/self follows and purchases do not grant access |
| Feed/search/previews/private media | `20261205060000_private_social_content.sql`, `social-media`, `ProtectedMedia.tsx`, `useMediaUrl.ts` | Shared post/profile/storage checks; paid access is additional, not an approval substitute. Full search/preview function audit and hosted-origin checks remain release gates |
| Notifications and messaging | Existing notification components, `Messages.tsx`, `dm_*`, `send-direct-message` | Persistent paths exist; recipients/participants, retries, unread state, private previews and moderation need two-account tests |
| Moderation | `Moderation.tsx`, `moderate-content` | Legacy function checks header presence before service-role access and assumes safe on parsing failure. Fix verified moderator identity, scope, audit logs and fail-closed results before release |
| Space and terminal | `SpaceBackground`, shared scene/Voyage components, `Terminal.tsx` | Preserved. Test phone/reduced-motion navigation and third-person scene interactions independently of backend claims |

Private storage migration preserves accounts, objects and legacy references.
`20261206000000_post_returning_rls.sql` adds the row's own author branch to the
read policy so the composer's actual `INSERT RETURNING` and safe conflict retries
work before stable lookup helpers can see a newly inserted row. Existing write
ownership and ancestor-access restrictions remain in force.
`post-media` and `paid-media` are private. New attachments use bucket/path
references; only `social-media` can mint bounded **60-second** links after the
same caller visibility check. Direct browser storage signing is denied. Grants
revoke new signatures immediately; issued bearer URLs expire within 60 seconds.
Previously downloaded/CDN-cached public files cannot be recalled: verify old
public URLs fail at origin and arrange cache invalidation before release.
External image references are not silently rehosted. Local token-expiry tests
are not live Supabase Storage evidence.

## 2. Discovery and outside content

Implementation: `20261206010000_discovery_pilot.sql`, `discovery-import`,
`_shared/discoveryImport.ts`, `_shared/discoveryParser.ts`, `src/lib/discovery.ts`,
`DiscoveryCard.tsx`, `DiscoverySources.tsx`.

| Requirement | Implementation / gate |
| --- | --- |
| Permitted news, social posts, funny videos/digital content | Start with owner-approved RSS/Atom metadata. Official API adapters require their own verified provider contract; arbitrary scraping is not supported |
| Owner source approval/pause/removal | Admin RLS, explicit permission reference, new sources unapproved and paused. Pause stops future collection; removal hides all source items under RLS |
| Original link, source/creator, publication time | Canonical HTTPS original, source publisher credit, optional creator/time. Missing publication dates are labeled, not fabricated |
| Embeds and link fallback | Known YouTube official embeds only, loaded after user action; original link always available, including frame failures. No raw publisher HTML or downloaded/rehosted media |
| Duplicate/retry safety | Tracking-parameter canonicalization, unique canonical URL, ignore-duplicate inserts. Share-with-comment uses an idempotent caller UUID and preserves credit/link in an ordinary native post |
| Hide/mute/moderate | Per-viewer hide/mute tables applied at data-serving RLS, owner item removal, source removal. Shared native posts retain author text/attribution; native moderation remains a separate responsibility |
| Avoid source flooding | At most ten candidates per source/run and twenty sources/run; feed caps two cards/source and sparse Home placement. Larger-volume fairness and discovery pagination are later pilot refinements |
| Import/embed failure isolation | Failed sources produce recorded outcomes and do not stop other sources; native feed loads independently. Original links remain usable when an embed disappears |
| Test environments | Clearly labeled dev-only discovery fixtures, parser/disabled-job/credential/deduplication tests, disposable SQL policy tests. No synthetic account/card is presented as a live import |

Server settings: `DISCOVERY_IMPORT_ENABLED` (default disabled),
`DISCOVERY_ALLOWED_HOSTS` (exact publisher host allowlist),
`DISCOVERY_JOB_TOKEN` (dedicated revocable scheduler token, at least 32
characters), plus existing server-only Supabase credentials. Verified admins
may invoke the same job; ordinary member tokens cannot. Rotate/revoke the job
token server-side. Logs contain status/counts, never tokens or imported text.

Bounded fetches reject credentials, non-HTTPS/private literals, private DNS
answers, redirects, oversized/non-XML responses and XML entities. **Before live
activation**, enforce outbound egress/DNS pinning against rebinding; a separate
DNS check followed by ordinary fetch is not a pin. Obtain actual publisher
collection/embed rights, configure hosts, rehearse in authorized staging, review
content and source failure/removal, then explicitly enable the job. No live
source or permission has been supplied.

## 3. External account connectors

`src/lib/social/providers.ts` is the social capability catalog. Other service
inventory lives in `src/lib/connectors/registry.ts` and
`supabase/functions/_shared/connectorManifest.ts`. `connector-oauth`,
`connector-credentials`, `connector-action`, and `_shared/connectorAdapters.ts`
are existing server-side foundations, not verified live connections.

| Provider | Repository evidence | Capability gate |
| --- | --- | --- |
| YouTube | Google OAuth; YouTube action adapter | Prove identity and read/feed, comments, publishing, analytics and earnings scopes separately |
| Facebook | OAuth and action adapter | Page identity/scopes/app review; do not imply access to arbitrary personal feeds or DMs |
| Instagram | OAuth and action adapter | Professional-account/Page linkage and separately approved publish/comments/messages/insights |
| TikTok | OAuth present; no matching action adapter in inspected adapter map | Provider review and action implementation before publishing/import claims |
| X | OAuth and action adapter | Current API tier/scopes, rate limits, publishing and inbox permission separately |
| Snapchat | OAuth present; no matching action adapter in inspected adapter map | Verify permitted identity/creator APIs; no unsupported inbox/feed claim |
| Twitch | OAuth and action adapter | Broadcaster identity, moderation/chat/analytics and earnings availability separately |
| Additional social catalog | Threads, LinkedIn, Pinterest, Reddit, Discord, Telegram, WhatsApp Business, Bluesky, Mastodon, Tumblr, Medium, Vimeo, Flickr, Shopify social channels | Adapter/configuration vary. Catalog availability is not app approval or authorization |
| Additional existing service adapters | WordPress, Shopify, Spotify, SoundCloud; Reddit/Discord/Bluesky/Mastodon/Medium action adapters | Preserve existing callers; verify each authorized capability and source account independently |

For the first owner-selected provider, verify callback allowlist and
`/auth/callback`, one-time state/PKCE, identity, exchange, encrypted server token
storage, approved scopes, refresh, disconnect/revocation and mobile redirects.
Only server-written verified connection rows can show Connected. Show linked
identity, permissions, disconnected/unavailable/reconnect-required states.

Publish-once needs destination selection, provider-specific preview/limits,
durable per-destination attempt IDs/results, and retries that never repost to
successful destinations. Unified supported messages/comments/replies must retain
the source account and permissions; analytics must identify source/time units.
No authorized provider staging account, configuration proof or first-provider
choice was supplied. Do not aggregate unsupported APIs or invent live metrics.

## 4. Streaming, Studio, earnings and gifts

| Requirement | Existing evidence / remaining dependency |
| --- | --- |
| Easy go-live, ingest/playback/moderation | `GoLiveButton`, `LiveRoom.tsx`, `stream-ingest`, `BroadcastPanel.tsx`; media-server RTMP/SRT/playback and verified webhook configuration required |
| OBS Studio, Streamlabs, Restream | `stream-ingest` describes these clients; OAuth inventory includes Streamlabs/Restream. Verify encoder setup, stream-key handling, live/offline status and actual playback; do not equate OAuth with video transport |
| Profile/Trading/Movie Theater/Cyber Arena/Studio live experiences | Existing profile/live, `Trading.tsx`, `Theater.tsx`, arena and Studio routes; map room ownership, ingest, playback permissions, chat/report/moderation and mobile/reduced-motion behavior per surface |
| Adobe/Canva project import | `creative-import`, OAuth provider inventory; verify actual file/project API rights and editable import formats before claiming supported workflows |
| Authorized cross-platform earnings | `Monetization.tsx`, `CrossPlatformEarnings`, `creator_earnings`, connector framework; separately verify real provider payouts/programs and data freshness, currencies and permissions |
| Earnings categories | Track platform payouts/creator programs, sponsorships, affiliate links, merch/digital products, fan payments and licensing separately with real provenance; no synthetic totals in live screens |
| Paid subscription tiers | `Subscription.tsx`, tier checkout/server functions; owner-approved pricing/entitlements, sandbox payments, invoices, cancellations/refunds and accounting gates |
| Unified gift gallery | `GiftGallery.tsx`, gift/tip-related flows are existing foundations. Preserve gifting across supported original platforms, not a claim that value already settles cross-platform |
| Cosmetic snipes | `SnipeLayer`, `CrackOverlay`, `SniperStrike`, `useSnipeStatus` implement temporary visual effects. Audit every server/payment path against cosmetic-only rules; owner early-clear controls, cooldowns, caps, anti-pile-on/moderation and pricing need review |

Before any live gift payment: identify the original creator/platform and
authorized recipient, ledger gross/net/currency/fees, deduplicate transactions,
define settlement timing/reconciliation, refunds/chargebacks and provider
support, and resolve the **owner-approved payout split**. Do not promise money
reaches every creator/platform until the recipient and settlement route work.
Snipe paid repair and creator payout decisions remain unresolved; never attach
account suspension or publishing/access penalties to the effect.

## 5. Commerce, markets and wider modules

| Requirement | Existing evidence / activation gate |
| --- | --- |
| Shop/Market tabs and inline checkout | `FeedShopTab`, `FeedMarketTab`, `Shop.tsx`, `PostCard`, `src/lib/commerce.ts`; native inventory/products exist, full order/checkout/fulfillment rehearsal needed |
| Cyber World/Arena/Studio commerce | Existing routes; map product ownership, inventory reservation, orders, fulfillment, returns and digital delivery separately |
| Stripe, PayPal, Shopify | Stripe checkout/webhook functions and Shopify action adapter exist. PayPal remains a candidate unless an actual configured adapter/settlement is demonstrated; no candidate is declared live |
| Crypto prices/candles/order books | `Trading.tsx`, `_shared/marketProviders.ts`, `get-crypto-prices`, candle helpers and exchange routes; identify live provider, quote timestamp and stale/error states per data type |
| Equities/pinnable charts/NFT metrics | Chart components/`chartPost.ts`, `get-nft-market`; verify equities and NFT floor/volume provenance, freshness and permissions independently |
| Candidate market providers | Coinbase, Crypto.com, CoinGecko, Twelve Data, Alpha Vantage, TradingView: verify each configured adapter and actual allowed API/data license; a name/chart embed is not proof of live data |
| Read-only wallets | Wallet model/provider components exist; verify address/network ownership and balance provenance without exposing keys or implying trading rights |
| Mining, AI bucks, on-chain connections | `Miners.tsx`, `SolarSystemVoyage.tsx`, Voyage documentation and existing wider services; preserve roadmap, define operating/custody/economic dependencies before activation |
| Spaceship miner purchases/trading pools | Preserve concepts; require inventory/fulfillment, authorized payment/custody path, pool/accounting terms, security/financial review and explicit owner approval |

## 6. Evolution, Goliath and pilot

Evolution remains **disconnected**. The repository and accessible organization
lookup did not establish its authoritative contract or staging counterpart.
Required owner/counterpart inputs are: exact service/environment and base URL;
identity/health/integration-status endpoint paths and schemas; authentication,
dedicated scoped credential provisioning/rotation/revocation; expected failures;
and counterpart implementation. Do not invent endpoints or broaden responses
to private posts/messages/media, raw accounts or credentials. Sanitize request
outcome logs. Only a real authenticated staging round-trip can establish live
status; locally tested fixtures must be labeled separately.

Goliath's actual install/access path, host/platform, build/channel and authorized
test environment could not be established from repository evidence. Required:
owner-supplied access/install URL or package, environment identity, supported
device/browser, two tester accounts and reset/rollback procedure.

Pilot acceptance checklist:

1. Join/sign in, restore session after reload, identify the correct account.
2. Browse Home, Following and Discover; follow a public account.
3. Publish a native post, reload, verify stored author and second-account view.
4. Reply/react/open a profile/thread, then return to the same center-feed position
   without duplicate pages; repeat on a phone and with reduced motion.
5. Request private access; author approves once, stranger remains denied,
   revoke and verify direct links/media/signature expiry.
6. Import a permitted staging source or clearly labeled fixtures; verify credit,
   deduplication, hide/mute, unavailable embed fallback and source/item removal.
7. Collect where testers get stuck, what native/discovery cards they actually
   use, and source-flooding/failure feedback before fixing the feed mix.

## Verification and release checklist

Run `bun run build`, both `bunx tsc --noEmit -p tsconfig.app.json` and
`tsconfig.node.json`, `bun run test`, `bun run lint`, relevant disposable SQL
fixtures and available repository CI. No tracked GitHub Actions workflow existed
at initial inspection. Baseline lint after the collision fix was **221 errors,
56 warnings**; report new findings separately, do not imply the lint gate passed.
The draft PR records exact current SHA and actual command/preview results.

Require denial tests for anonymous/cross-account/private post/media access,
approval/revocation, post persistence, feed restoration/tied timestamp paging,
import retries/duplicates/disabled state/invalid credentials, broken embeds and
source moderation/removal. Hosted two-account UI, complete migration history,
Storage expiry/origin cache, provider staging, Evolution round-trip and Goliath
pilot remain separate evidence gates, not substitutes for local tests.

See [backend blockers](backend-integration-blockers.md) for native publishing,
moderation and historical-media release blockers. Open owner decisions remain:
first external provider, permitted initial sources and final feed mix, gift
payout split and settlement support, subscription/gift/snipe pricing and repair,
creator anti-abuse controls, payment activation, and wider mining/pool economics.

### Actual local results for this increment

| Command / check | Actual result |
| --- | --- |
| `bun run build` | Passed; existing chunk-size/dependency annotation warnings remain |
| `bunx tsc --noEmit -p tsconfig.app.json` | Passed |
| `bunx tsc --noEmit -p tsconfig.node.json` | Passed |
| `bun run test` | 253 passed, 37 files |
| `bun run lint` | Failed: 220 errors, 56 warnings; baseline 221 errors, 56 warnings. One existing paging `any` was removed; no new-code lint findings |
| Targeted ESLint on new discovery/navigation/tests and media hook | Passed |
| `bunx deno check supabase/functions/discovery-import/index.ts supabase/functions/social-media/index.ts` | Passed; ephemeral Deno was used after the local executable was unavailable |
| `psql -h /tmp/cyberlink-social-pg-fbbc0d72 -p 55439 -d postgres -v ON_ERROR_STOP=1 -f supabase/tests/private_social_content.sql` | Passed in the task-owned disposable cluster; includes discovery assertions and rolls everything back |
| `git diff --check` | Passed |
| Production asset search for fixture labels/parser text | No matches; fixture routes/code excluded |
| Tracked GitHub Actions / draft PR checks | None available; not a claim that CI passed |

The SQL fixture tests actual composer-shaped `INSERT RETURNING`, public author
persistence, private denial, cross-account writes, approval/revocation,
storage-alias denial, import uniqueness, source approval/removal, per-user
hide/mute, attributed share retries, private-author discovery shares and
moderator-only item removal. The fixture's admin-role stand-in and simulated
Auth/Storage schemas are explicitly not a full hosted Supabase rehearsal.

Preview: `bunx vite --host 127.0.0.1 --port 8086 --strictPort`, then
`http://127.0.0.1:8086/__discovery-preview`. Browser checks at **1280 x 720**:
two RSS fixture entries deduplicated to one; unavailable embed retained the
original link; 12 fixture cards became 11 after hide and 8 after source mute;
share-with-comment retained publisher/original URL in an explicitly browser-only
fixture result. Opened a fixture thread from center scroll **1350 px** and
returned to **1350 px**, difference **0 px**. This caught and fixed cleanup
overwriting the saved position when the shorter thread clamped scrollTop.
A screenshot confirmed the existing three-column/space layout and test labels.

These are fixture UI results, not real posting/reload, signed-Storage HTTP,
live-source, phone, provider or Evolution evidence. Preview/database helpers are
stopped after checks. The PR records the exact committed SHA and remaining gates.
