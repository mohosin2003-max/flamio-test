<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Opening hours and scheduled-order slots live in `src/lib/opening-hours.ts` (pure, Asia/Dhaka) with the server read in `opening-hours.server.ts`; placeOrder and game play re-check them server-side — one source of truth for browser preview and server enforcement.
- Scheduled pre-orders are ordinary `orders` rows with status `scheduled`; `activate_due_scheduled_orders()` (run by the minute dispatcher) flips them to `placed`, which reuses the existing alert/Kitchen/alarm path — no parallel order system.
- Home install UI is isolated in InstallAppBanner; it consumes browser install events without registering or changing service workers, keeping notification delivery independent.
- Keep shared staff navigation eagerly imported by the root layout so a separate lazy navigation download cannot replace the entire workspace with a route error.
- Client access shape comes only from `serializeOwnerAccess` (src/lib/access-shape.ts): `isOwner` means the real Owner role, `hasWorkspaceAccess` gates the workspace — mixing them hid My Duty from Staff.
- Burger Boost public settings use a narrow read-only owner-max RPC through a server publishable client; Owner settings RPCs require a verified Owner role through the authenticated client before loading privileged transport.
- Burger Boost's in-game Store Discount uses the public-settings query and a fail-closed HUD-only cap; keep the raw meter and practice score independent so display limits cannot alter gameplay or rewards.
- Step 4B order inserts always send the intended idempotency column and fail visibly on an unapplied schema; the in-memory ledger is not a database-level guarantee.
- Burger Boost release locks are read only through `isReleaseOpen` (src/lib/burger-boost-reward-flow.ts), open only for a literal `true`; every server reward/coupon/reward-checkout entry checks it before any RPC, so missing or malformed config fails closed.
