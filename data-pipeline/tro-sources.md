# TRO sources checked (2026-12-20)

| Authority | Page | List? | Update cadence (apparent) |
|---|---|---|---|
| DfT D-TRO service | https://d-tro.dft.gov.uk/ and https://www.gov.uk/guidance/digital-traffic-regulation-orders-d-tro-service | API, free, registration + DfT approval; coverage and rights-of-way content unconfirmed | Live feed when publishers submit; coverage patchy |
| Peak District NPA | https://www.peakdistrict.gov.uk/looking-after/vehicles/restrictions | Yes, 7 lanes with order+map PDFs | Ad hoc (last order Nov 2019) |
| Derbyshire CC | https://www.derbyshire.gov.uk/leisure/countryside/access/rights-of-way/traffic-regulation-orders/permanent-traffic-regulation-orders-affecting-public-rights-of-way.aspx | Yes, 7 + PDNPA cross-ref; no vehicle detail on page | Unknown |
| Yorkshire Dales NPA | https://www.yorkshiredales.org.uk/documents/current-traffic-regulation-orders-in-the-yorkshire-dales-national-park/html | Yes (12 TROs), but source PDF dated 12/10/2018 | Stale (2018) |
| North Yorkshire Council | https://northyorks.gov.uk/public-rights-way/rights-way-public-notices | Yes: permanent prohibitions + temporary closures (PDF per order, 2023-03 uploads) | Frequent (new temporary notices) |
| North York Moors NPA | https://www.northyorkmoors.org.uk/plan-your-visit/rights-of-way/permanent-traffic-regulation-orders | Yes, 7 orders as PDFs | Rare |
| Lake District NPA | https://lakedistrict.gov.uk/explore/plan-your-visit/rights-of-way-access/unsealed-roads/ (policy page: /caringfor/policies/tromanagement) | Yes, 4 unsealed roads | Appears actively maintained (permit dates to 2027) |
| Westmorland & Furness / Cumberland | https://www.westmorlandandfurness.gov.uk/parks-culture-and-leisure/countryside-access-and-rights-way/temporary-traffic-regulation-orders-ttros-affecting-rights-way | TTRO page only; not read in detail | Unknown |
| Powys CC | https://en.powys.gov.uk/article/2446/Permanent-closures-of-Public-Rights-of-Way-in-Powys and /article/2444/ | Yes (3 permanent, 1 temp); notes most temp info on Facebook | Irregular |
| Bannau Brycheiniog (Brecon Beacons) NPA | https://beacons-npa.gov.uk | No lane TRO list found (only temporary closure PDFs); see Powys | n/a |
| Shropshire Council | https://next.shropshire.gov.uk/outdoor-partnerships/countryside-access-and-public-rights-of-way/permanent-traffic-regulation-orders-on-byways/ | Yes, 4 BOATs | Unknown |
| Hampshire CC | https://www.hants.gov.uk/landplanningandenvironment/rightsofway/vehicles/tro | Yes, ~70 rows (parish, grid refs, date); no per-route links | Unknown |
| Surrey CC | https://www.surreycc.gov.uk/__data/assets/pdf_file/0019/225037/List-of-BOATs-and-TROs-April-2023.pdf | Yes, ~60 TRO BOATs; seed has about 24 | April 2023 edition |
| East Sussex CC | https://www.eastsussex.gov.uk/leisure-tourism/discover-east-sussex/rights-of-way/east-sussex/seasonal-byway-restrictions | Yes, 29 groups, 1 Oct-31 Mar | Unknown |
| North Northamptonshire | https://www.northnorthants.gov.uk/rights-way-and-searches/seasonal-byway-restrictions | Yes, 16 | Orders from Oct 2015 |
| West Northamptonshire | https://www.westnorthants.gov.uk/seasonal-byway-restrictions and /rights-way-and-searches/permanent-traffic-regulation-orders | Yes, 25 seasonal + 10 permanent | Orders 1990-2015 |
| Nottinghamshire CC | https://www.nottinghamshire.gov.uk/planning-and-environment/walking-cycling-and-rights-of-way/rights-of-way/news/byway-seasonal-closure-order-2019 | News item, 2 byways | 2019 |
| West Berkshire | https://www.westberks.gov.uk/prowrestrictions | PDF map + GIS only, no list read | Unknown |
| Dartmoor NPA | https://www.dartmoor.gov.uk/enjoy-dartmoor/outdoor-activities/walking/where-you-can-walk/access-and-rights-of-way-notices | No byway TRO list found | n/a |
| Exmoor NPA | https://www.exmoor-nationalpark.gov.uk (closure notices in search) | Only temporary 6-month closure notices, mostly footpaths/bridleways; no permanent BOAT list found | Frequent notices |
| South Downs NPA | https://www.southdowns.gov.uk (BOAT committee papers) | No list; committee reports only. Relevant TROs sit with Hampshire/East Sussex/West Sussex | n/a |
| Wiltshire Council | https://apps.wiltshire.gov.uk/RightsOfWay/Closure | Closure app only, no permanent list found | n/a |
| Dorset, Somerset, B&NES, Snowdonia/Eryri/Gwynedd, Pembrokeshire Coast, Northumberland NP/CC, New Forest, Cumbria (Cumberland) | various | No list found in this pass (Somerset and B&NES have general TRO pages: https://www.somerset.gov.uk/TRO, https://www.bathnes.gov.uk/node/41089 - not read) | n/a |

Not checked or no result: Kent, Oxfordshire, Herefordshire, Gloucestershire, Lincolnshire, Suffolk, Norfolk, Wales (other than Powys).

## Geocoding pass 2026-12-21

Method note: Bash/curl cannot reach most council hosts through the proxy, and WebFetch returns a model's extract of the page/PDF rather than raw text (several hosts also block it via robots.txt: all peakdistrict.gov.uk and en.powys.gov.uk PDFs). "verified": true was therefore given only where a primary order/notice PDF or the park authority's own order page returned quoted operative text; council list tables (Hampshire, Surrey, East Sussex, Shropshire) are recorded with grid refs as printed but left verified false. lat/lon left null throughout (no source stated coordinates). New fields: grid_ref_start, grid_ref_end, grid_ref (single), location_desc, grid_ref_suspect, verified, verify_note.

Counts (180 entries):
- With at least one grid ref (grid_ref/start/end): 109 (6 flagged grid_ref_suspect: Horsehead Pass "SO" prefix, Pockley Moor numeric format, Shropshire BOAT 45 end ref, Headley 36 and Kingsley 29 identical refs, East Sussex Iden 28). 41 entries have a location_desc.
- verified true: 24 (NYM 6 of 7, Yorkshire Dales/NYCC 10, Derbyshire 4, Lake District 4).
- Marked status "remove": 1 (Fewston, Kex Gill works closure; new A59 road opened 25 Aug 2026; order lapse not itself confirmed).
- By authority with grid refs: Peak District 7/7 (from PDNPA TRO Report 2020, order PDFs blocked); Hampshire 30/30; Surrey 24/24; East Sussex 29/29; Shropshire 4/4 (one start ref malformed, omitted); Yorkshire Dales/NYCC 10/13; Lake District 2/4; Derbyshire 1/7; Powys 1/3; NYM 1/7 (orders describe roads, no grid refs).

Caveats for the app:
- Surrey refs are 3-digit pairs, Hampshire some 4+4 digit with no letters, Yorkshire Dales Long Lane/Mastiles Lane no letters: 100 km square not printed, so do not convert without a square (Surrey list gives OS Explorer map numbers only). Hampshire 6+6 digit refs are full numeric easting/northing.
- Hadlow Down 22 start ref (printed "TQ 529 2444") and Shropshire BOAT 28 start ("SO5685467") are malformed and were not recorded.
- Powys Monks Trod temporary: closure page shows expiry 1 Sep 2026; 26 Feb 2026 extension notice not readable, current end date unknown. Peak District Derby Lane: PDNPA's 2020 report says legal status was still being determined.
- Derbyshire Jacob's Ladder: linked PDF is a 2019 Cabinet Member report, not the made order. The Clough, Bamford is an ETRO 1 Oct 2026 to 31 Mar 2028 (wording "one-way (except cycles)" ambiguous).

Remaining gaps (no location from any source reached):
- North and West Northamptonshire (16 + 25 seasonal, 10 permanent) and Nottinghamshire: pages give parish, route code, date and a map PDF only; map PDFs not read. These 52 entries have no location.
- Derbyshire Kinder Road and Beresford Dale PDFs are scans with no text; Feeding Hay, Moss Road, Jacob's Ladder, The Clough have descriptions only.
- NYM Hambleton Drove Road PDF unreadable; NYCC Pockstones Moor and Turbary Road PDF URLs not obtainable; Lake District Gatescarth and Little Langdale have no grid ref on the pages; Powys permanent orders blocked.
- Peak District order texts (exemptions, exact dates) not read; Yorkshire Dales list is the 2018 PDF and may be out of date.
