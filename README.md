# Gitpay

Tracks Pump.fun creator fees that coins route to GitHub accounts: what each dev has claimed, what is still waiting in their vault, and what each coin has collected but not yet distributed.

Read-only. It holds no keys and signs nothing.

## Run it

```
npm install
npm run demo          # made-up data, no RPC needed
SOLANA_RPC_URL=https://your-rpc npm start   # live mainnet index
npm test
```

Open http://localhost:3000. Deploy on Render with the included `render.yaml`; set `SOLANA_RPC_URL` there.

## Where the numbers come from

Everything is read from Pump's fee program (`pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ`), using the layouts in Pump's public IDL.

| Figure | Source |
|---|---|
| Ready to claim now | Lamport balance of the dev's `SocialFeePda`, minus rent |
| Claimed | `total_claimed` stored in that account |
| USDC waiting | The vault's USDC token account. `total_stable_claimed` is not shown: its units are unconfirmed and some values look implausible |
| Coin to dev link and share | `SharingConfig` accounts whose shareholders include a GitHub vault |
| On the way | The coin's creator vault balance times the dev's share |
| Earned for dev, per coin | `DistributeCreatorFeesEvent` in the vault's transaction history, plus what is on the way. Read when a vault page is opened, and ahead of time for the 25 biggest |
| Username | GitHub's API, from the numeric id stored in the vault (cached in `data/`) |
| Coin name, ticker, image | The RPC's DAS `getAssetBatch`, where offered |

## Sign-in and claiming

Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` to turn on "Sign in with GitHub". It requests no scopes, reads the username and public organizations, and discards the access token.

A signed-in dev sees their own vault, a guided claim, and a CSV of past claims. **Gitpay cannot claim for them.** `claim_social_fee_pda` must be signed by Pump's `social_claim_authority`, and Pump's docs say claims work only through pump.fun. The page watches the vault on-chain and moves on when the claim lands.

## Known limits

- **GitHub's platform code (2) is not in the IDL.** Every vault is re-derived from its seeds and dropped on mismatch.
- **Claimed and unclaimed are per dev.** Pump keeps one vault per GitHub account. A vault page shows what each coin earned the dev in total, not which coin's fees were claimed.
- **On the way covers the bonding-curve vault only.** Fees still on the AMM side are not counted until swept.
- **The coin scan is heavy.** It reads fee-sharing configs in 256 slices, once an hour. Solana's public RPC throttles it, so a private RPC is faster and more reliable.
- **On the way is checked for coins paying the biggest vaults** every refresh, and for all coins paying 1+ SOL vaults once an hour. Others show n/a.
- **Usernames fill in over time.** Without `GITHUB_TOKEN`, GitHub allows about 60 lookups an hour. Unnamed accounts show by GitHub id, and searching a username looks it up directly.
- **Coin images need an RPC with the DAS API.** Names and tickers fall back to on-chain metadata.
- **Cash-out is a placeholder.** No payout partner is wired in.

## Brand

Logo files are in `public/brand/`: the mark in green, black and white (SVG), the app icon (SVG and PNG), the logo with its name (PNG), and the 1200x630 link preview. Motion lives in `public/motion.css` and `public/motion.js`, and is switched off for visitors who ask their device for reduced motion. The docs page is `public/docs.js`.

## Home page and market caps

- `public/video/` holds the film and its clips, rendered in Blender from the scripts in `film/`. `public/steps.js` plays them and keeps the step list in time.
- `/api/featured` returns the six accounts with the most unclaimed fees, with their public GitHub bio, most-starred repo and top coin.
- `src/market.js` reads market caps from Pump's bonding curve, or the PumpSwap pool after graduation. They are cached for five minutes.

## Dev pages and community support

- `public/dev.js` builds the front-page dev card, the profile card and the community section.
- `/api/community?mints=` returns each coin creator's own description and links. `src/community.js` reads them from the coin's metadata file. That address is untrusted, so the server only connects to public addresses over https, follows no redirects, caps the size and time, and keeps only `https` links.
- Payout counts, dates and monthly totals come from the vault history in `src/history.js`.
- Icons are from Lucide (ISC licence), in `public/icons.js`.

## Direct support

`#/support` explains how developers can be paid in ordinary money. `src/sponsors.js` works out which accounts have a GitHub Sponsors page: through GitHub's API in batches when `GITHUB_TOKEN` is set, or by slowly checking the public sponsors pages when it isn't. Results are kept for three days. The "Sponsor on GitHub" buttons are plain links to GitHub, so Gitpay never handles that money.

Paying coin fees out as sponsorships is not built. The page labels it "Coming next".
