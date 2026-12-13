# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zhangtengfei1101/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zhangtengfei1101/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: every protocol in the sealed DefiLlama snapshot that
records no token yet (minus wrapped/staked/bridged/CEX products whose token
already trades), ranked by implied value if a token launched today.

**Implied value = TVL x category multiple x momentum x maturity x chain breadth**

- Category multiple: median market-cap/TVL of live-token protocols in the
  same category, shrunk toward the global median by sample size.
- Momentum: 7-day TVL change, clamped and half-weighted.
- Maturity: years running with no token — proven and overdue beats brand-new.
- Breadth: a capped bonus per extra chain.

Every factor is printed on the dashboard, and the page recomputes each row
in the browser, so the board and the code visibly agree. Each protocol
carries a farm plan with capital band, costs and time horizon.

## Run it

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# then open out/dashboard/index.html
```

Node 22.18+, standard library only, no network.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) for token-radar-01.</sub>
