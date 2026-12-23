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
| Waiting in vault | Lamport balance of the dev's `SocialFeePda`, minus rent |
| Claimed | `total_claimed` stored in that account |
| USDC waiting / claimed | The vault's USDC token account / `total_stable_claimed` |
| Coin to dev link and share | `SharingConfig` accounts whose shareholders include a GitHub vault |
| Not yet distributed | The coin's creator vault balance times the dev's share |
| Username | GitHub's API, from the numeric id stored in the vault (cached in `data/`) |
| Coin name, ticker, image | The RPC's DAS `getAssetBatch`, where offered |

## Known limits

- **Not yet run against mainnet.** It was built where Solana RPCs were unreachable. The decoders are tested against buffers built from the IDL, and the server and UI against demo data. Check the first live index against a vault you know.
- **GitHub's platform code is assumed to be 2.** The IDL does not list it. Every vault is re-derived from its seeds and dropped on mismatch, so a wrong code shows as zero GitHub vaults, not wrong data.
- **Claimed and waiting are per dev, not per coin.** Pump keeps one vault per GitHub account. Splitting it by coin needs each coin's distribution history.
- **Not yet distributed covers the bonding-curve vault only.** Fees still on the AMM side are not counted until swept.
- **The full config scan needs a paid RPC.** `SHARING_SCAN=perVault` works on smaller plans, at ten queries per dev.
- **Coins with no DAS metadata show by address.**
- **Cash-out is a placeholder.** No payout partner is wired in.
