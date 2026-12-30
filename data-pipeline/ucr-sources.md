# UCR / List of Streets sources (England & Wales)

Research date: 2026-12-21. Desk research only; no data downloaded. "Unverified" = not confirmed on the page read.

## Key finding

No national open dataset flags "on the List of Streets" or "unsurfaced". The List of Streets is held per highway authority (Highways Act 1980 s.36(6)) and nationally in the NSG/ASD, which is licensed, not open. Open data gives only partial proxies.

## Usable / partly usable sources

| Source | URL | Format | Licence | Distinguishes unsurfaced? | Updated |
|---|---|---|---|---|---|
| OS Open USRN | https://www.ordnancesurvey.co.uk/products/os-open-usrn | GeoPackage, MultiLineString; attributes: usrn, street_type | "Free to use"; OGL v3 likely, not stated on dataset page (unverified) | No. street_type is only name type (designated, described, numbered, unofficial). No surface or maintenance field | Monthly |
| OS Open Roads | https://www.ordnancesurvey.co.uk/products/os-open-roads | GeoPackage/Shapefile | OGL v3 (stated in tech spec) | No surface field. roadClassification includes Unclassified / Not Classified. Whether unsurfaced tracks are included: unverified | Periodic (spec v2.4, 2023) |
| Devon CC, category 12 routes ("unmetalled roads with vehicular access") | https://www.devon.gov.uk/accesstoinformation/?p=951 | Shapefile / GML / KML / CSV on request | Not stated | Partly. Category 12 = routes not serving property, "generally, but not always" unmetalled. Not a complete UCR record | Not stated |
| Brighton & Hove ArcGIS FeatureServer "Unmaintained_Public_Highway" | https://gis.brighton-hove.gov.uk/server/rest/services/Hosted/Unmaintained_Public_Highway/FeatureServer/layers | ArcGIS REST, polygons | None stated | Unmaintained highway, not unsurfaced as such. Tiny urban area, so low value | Unknown |
| Dorset "unclassified roads" | https://www.data.gov.uk/dataset/unclassified-roads | Metadata only; no data link seen | "PSMA licensing" per page | No. Roads maintainable at public expense. Last updated 2016 | 2016 |
| Hampshire / Lincolnshire / Cornwall / Powys / Somerset ROW data | e.g. https://www.hants.gov.uk/aboutthecouncil/informationandstats/opendata/opendatasearch/publicrightsofway | Shapefile/ArcGIS (Hampshire OS OpenData) | Hampshire OGL-style | ROW only (BOAT, RB, FP, BW). Not List of Streets (unverified for UCR content) | Varies |

## Map-only / not usable

- FindMyStreet / NSG (https://nsg.esdm.co.uk/faqs): shows maintainable-at-public-expense status for England and Wales. It is "personal use only", has no Excel/CSV export (PDF only), and has no API for individuals. Scraping would breach its terms. The best truth source for a human to check by hand.
- Trailwise / Green Lane Association UCR layer (ORPA): https://trailwise-temp1.esdm.co.uk/what-do-the-layers-options-mean. Copyright GLASS. No licence or download. Do not copy.
- TRF Green Road Map: https://trail.trf.org.uk (PDF guide). Third-party use needs "express permission". No GPX or data download.
- North Yorkshire: PDF list of streets (Jan 2012) plus ArcGIS Experience map (https://www.northyorks.gov.uk/roads-parking-and-travel/roads-and-pavements/road-records-and-searches). The ArcGIS layer behind it might be queryable (unverified).
- Cumberland / Westmorland & Furness: PDF lists of unclassified roads by name (e.g. Carlisle Unclassified.pdf). No geometry.
- Suffolk: PDF list of streets, no geometry.
- Gloucestershire: List of Streets inspection only, at Shire Hall.
- Staffordshire: viewable only via FindMyStreet.
- Hampshire, Lincolnshire, Somerset, Powys, Gwynedd, Wiltshire, Derbyshire, Shropshire, Cornwall: no List of Streets open dataset found in searches. Not proven absent; ROW data is open for some, but UCR data was not found.

## Licensing caveats

- OS Open products are fine for personal use. Attribution: "Contains OS data (c) Crown copyright and database right [year]".
- NSG/ASD, OS MasterMap Highways and the Highways Network are licensed (PSGA or commercial). They hold the real maintenance flag (ASD type 51) but are not obtainable free by an individual.
- Council data marked "subject to PSMA licensing" (Dorset) embeds OS licence terms.
- Scraping ArcGIS Experience layers or GLASS/TRF maps without permission is a copyright/database-right risk, even for a personal app.

## Legal caveat

Being on the List of Streets only preserves motor rights where (NERC Act 2006 s.67(2)(b)) the route was not mainly used by pedestrians/horse riders in 2005 and other exceptions do not apply. The List of Streets does not on its own confirm a legal right to drive, so "legal" tagging should always carry a "check with authority" caveat. (Statutory background; not re-verified in this research.)

## Recommendation

1. Keep BOATs as "confirmed" (council ROW data).
2. Build a UCR candidate layer free: OS Open Roads (roadClassification = Unclassified/Not Classified) minus anything matching tarmac-like residential coverage, cross-checked against OS Open USRN lines. This only yields "possible UCR", not unsurfaced or listed. Mark "check first". Inference is unverified; test on a known lane first.
3. Add per-council layers opportunistically where truly open: Devon category 12 (request shapefile; ask licence), then any ArcGIS REST layers found for specific counties. Treat as "council-listed" tier with source and date shown.
4. For the final legality check, link out to FindMyStreet (user views it themselves) and the highway authority's records contact. Do not ingest it.
5. Optionally email GLASS/TRF for data-sharing permission; they are the only sources with national coverage of ORPA UCRs.
6. Optionally FOI/EIR request: ask each target authority for its List of Streets with GIS geometry (EIR, free, authority must supply in available format). Realistic for a few home counties; results come with whatever licence the council attaches.

## 5-line summary
1. No national open List of Streets exists; the real data is in NSG/ASD, which is licensed and not free for individuals.
2. OS Open USRN and OS Open Roads are free but have no surface or maintainable flag, so only "possible UCR" can be derived.
3. Only Devon (category 12 routes) was found offering per-council geometry for unmetalled roads; licence is unstated.
4. Trailwise, TRF and FindMyStreet cover UCRs well but are copyright or personal-use only, so link out and do not ingest.
5. Best path: BOAT = confirmed, Open Roads/USRN = candidate, EIR requests to target councils for list-of-streets geometry.
