# Data Sources & Access Conditions

## Source registry (Admin → Research Sources)

| Source | Type | Method | Access level | Use |
| --- | --- | --- | --- | --- |
| NAPIC / JPPH | GOVERNMENT | API | PUBLIC | Official transaction portal; licensed e-Data extracts feed market statistics. |
| Department of Statistics Malaysia | GOVERNMENT | API | PUBLIC | Census/demographic context. |
| Bank Negara Malaysia | GOVERNMENT | API | PUBLIC | OPR/SBR decisions and monetary policy statements (RateRecord). |
| KPKT (Ministry of Housing) | GOVERNMENT | CRAWL | PUBLIC | Housing policy announcements and strata guidance. |
| iProperty Malaysia | PORTAL | MANUAL | RESTRICTED | Research target only — automated access requires a data agreement. **Never crawled.** |
| PropertyGuru Malaysia | PORTAL | MANUAL | RESTRICTED | Same policy as above. |
| The Edge Malaysia Property | NEWS | RSS | PUBLIC | Property market reporting. |
| Bernama Economy | NEWS | RSS | PUBLIC | National news agency; policy and market announcements. |
| NST Business | NEWS | RSS | PUBLIC | Business/property coverage. |
| The Star Property | NEWS | RSS | PUBLIC | Property section. |
| Malay Mail | NEWS | RSS | PUBLIC | General/housing coverage. |
| BRICKZ.my | PORTAL | MANUAL | LICENSED | Licensed transaction database; subscription required. |

## Access rules enforced in code

1. **No bypassing access controls.** The `property_data` agent refuses to crawl portals
   without a licensed agreement and says so honestly in its logs.
2. **Attribution required.** Every AI-drafted news entry stores `publisher`, `sourceUrl`,
   `aiSummary` flag and a retrieval date. The public news page links to the original report
   and never republishes full articles — summaries only.
3. **Sample data is labelled.** Seeded transactions carry `isSample=true` and
   `source="NAPIC (sample)"`; market statistics carry `verified=false` and are disclaimed in
   the UI ("Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for
   live data"). Asking prices are never presented as transacted prices.
4. **Bank rates are indicative.** Loan products store `lastVerified` + `sourceUrl` to the
   official bank page and are labelled "Indicative rates — verify with the bank".
5. **Monitoring is real.** Source checks perform actual HTTP requests (8s timeout) and flip
   source status ACTIVE/INACTIVE with WARN logs when unreachable.
6. **Operational switch to live data:** obtain NAPIC e-Data credentials / licensed feeds, set
   the source row to ACTIVE with the real method, and point the `market_research` /
   `property_data` agents' collection at the licensed endpoints — the approval pipeline and
   disclaimers then work against real records.
