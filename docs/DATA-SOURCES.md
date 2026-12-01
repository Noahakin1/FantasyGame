# Fantasy football data-source investigation

Reviewed December 1, 2026. This records what was checked and what the application actually uses. Public accessibility alone is not treated as permission to scrape or redistribute a dataset.

| Source | Documentation and access | Usage / licensing observation | TradeOrbit decision |
| --- | --- | --- | --- |
| KeepTradeCut | [Site](https://keeptradecut.com/), [terms](https://keeptradecut.com/terms-and-conditions) | The published terms expressly prohibit automated data collection, scraping, redistribution, and using their data in other websites/networked environments. No permitted public valuation API was established. | No scraping or integration. An import must come from a source the administrator is permitted to use; the CSV feature does not grant rights to KTC data. |
| FantasyCalc | [Site](https://fantasycalc.com/), [about](https://fantasycalc.com/about) | Public pages were reachable, but a documented redistribution license and supported public API contract for this game's use were not established from those pages. This is a finding about this investigation, not a claim that permission can never be obtained. | No undocumented endpoint dependency. The provider interface supports a future authorized adapter once licensing, settings, and format definitions are verified. |
| FantasyPros | [API product/access](https://www.fantasypros.com/api-data/), [terms of use](https://www.fantasypros.com/about/legal/) | Documents an API-key REST service. The free tier supplies sample data; personal production access is associated with HOF membership, while commercial/redistribution access is separately licensed. ECR rankings are not automatically trade-value charts. | No paid/account requirement and no scraping. A future adapter needs licensed production data and explicit trade-value/format mappings. |
| DynastyProcess | [Data repository](https://github.com/dynastyprocess/data), [README](https://github.com/dynastyprocess/data/blob/master/README.md), [GPL-3.0 license](https://github.com/dynastyprocess/data/blob/master/LICENSE), [player values CSV](https://github.com/dynastyprocess/data/blob/master/files/values-players.csv) | A published downloadable dataset intended to support applications/developers, with a GPL-3.0 repository license. The inspected CSV includes FantasyPros-derived dynasty `value_1qb` and `value_2qb`, `fp_id`, and `scrape_date`. Source/dependency rights and redistribution obligations still need to be honored. | Viable candidate for an explicitly attributed dynasty 1QB adapter. Not silently used for redraft or superflex: its two-QB field is not an explicit superflex valuation. No data from this repository is bundled. |
| Sleeper | [Public API documentation](https://docs.sleeper.com/), [NFL players endpoint](https://api.sleeper.app/v1/players/nfl) | Documentation states read-only access without an API token, free noncommercial use, commercial licensing by contacting Sleeper, a general request-rate ceiling, and guidance to retrieve the full player map at most once daily. Metadata is not a trade-value source. | Implemented optional manual metadata refresh, cached for 24 hours. Stable Sleeper IDs are persisted after matching; values remain from the valuation provider. |

## Default data

TradeOrbit supplies an original 120-player demonstration fixture, dated August 1, 2025, with independent redraft PPR, dynasty 1QB, and dynasty superflex values. Historical teams are part of that fixture. It does not claim to represent December 2026 prices or current injury reports.

## Provider contract

`ValuationProvider.refresh()` returns player records, source attribution, and a demo flag. A successful refresh creates a cached immutable snapshot. An unsuccessful fetch/import preserves the active snapshot. Imported per-player timestamps are retained; the displayed snapshot timestamp conservatively uses the oldest included valuation date.

The generic configured-feed adapter accepts the documented TradeOrbit import schema over HTTPS and reads its URL from server configuration. It does not infer permitted use from a URL or support arbitrary browser-supplied fetch URLs. Operators must choose a feed they are licensed to use.

## Images

No NFL headshots, logos, or third-party artwork are bundled. Player cards use original initial avatars. Imports can carry a permitted HTTPS `imageUrl`, with an initials fallback if the image fails. Sleeper metadata access is not assumed to grant unrestricted image redistribution rights.
