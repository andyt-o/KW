# Global & Regional Mapping APIs

Reference of mapping, geocoding, and routing APIs covering the entire globe.

## Global (Default)
* **OpenStreetMap + MapLibre (tiles / OSRM / Nominatim)**
  * **Free Tier:** Free (open-source; public endpoints are rate-limited).
  * **Account Required:** No (self-hosted or public demo).
  * **Notes:** Best open-source fallback; limited POI detail in some restricted regions.
* **Google Maps Platform**
  * **Free Tier:** Yes (per-SKU monthly free cap: 10,000 Essentials, 5,000 Pro, 1,000 Enterprise).
  * **Account Required:** Yes (billing account).
  * **Notes:** Best global coverage; restricted or blocked in `CN`, `KR`, `IR`, `VN`, `CU`, `SY`, `KP`.
* **Google Maps Embed API**
  * **Free Tier:** Free (unlimited standard map embeds).
  * **Account Required:** Yes (API key / billing account).
  * **Notes:** Simple iframe-based map display; no advanced SDK customization or programmatic routing.
* **Mapbox**
  * **Free Tier:** Yes (50,000 web loads/month).
  * **Account Required:** Yes.
  * **Notes:** Strong global vector tiles and routing; good coverage in Japan.
* **MapTiler / Geoapify**
  * **Free Tier:** Yes (limited monthly requests).
  * **Account Required:** Yes.
  * **Notes:** OSM-based hosted tiles, geocoding, and routing.

## North America & Europe
* **HERE Maps**
  * **Free Tier:** Yes (250,000 transactions/month).
  * **Account Required:** Yes.
  * **Notes:** Strong automotive, fleet, and EU/US enterprise coverage.
* **TomTom**
  * **Free Tier:** Yes (2,500 requests/day).
  * **Account Required:** Yes.
  * **Notes:** Strong automotive, traffic, and EU/US enterprise coverage.

## Mainland China (`CN`)
* **Amap (Gaode)**
  * **Free Tier:** Yes (verified dev: 1,500,000 JS map loads/month).
  * **Account Required:** Yes (Chinese phone number + ID or business license).
  * **Notes:** Uses `GCJ-02` coordinates; foreign map servers are blocked.
* **Baidu Maps**
  * **Free Tier:** Yes (daily quota for verified developers).
  * **Account Required:** Yes (Chinese phone number + ID or business license).
  * **Notes:** Uses `BD-09` coordinates.
* **Tencent Location Service**
  * **Free Tier:** Yes (quota-based).
  * **Account Required:** Yes (Chinese verification).
  * **Notes:** Uses `GCJ-02`; tightly integrated with WeChat.

## South Korea (`KR`)
* **Naver Maps**
  * **Free Tier:** Yes (300,000 loads/month, capped at 25,000/day).
  * **Account Required:** Yes (Korean phone/verification).
  * **Notes:** High-precision local data; Google lacks turn-by-turn navigation.
* **Kakao Maps**
  * **Free Tier:** Yes (300,000 loads/day, 100,000 search calls/day).
  * **Account Required:** Yes.
  * **Notes:** Strong local POI and address search.
* **TMAP**
  * **Free Tier:** Paid (limited or no free tier).
  * **Account Required:** Yes.
  * **Notes:** Dominant vehicle navigation and real-time traffic.

## Iran (`IR`)
* **Neshan**
  * **Free Tier:** Yes (daily developer limits).
  * **Account Required:** Yes (`+98` phone number + national ID).
  * **Notes:** Persian geocoding, POI search, and traffic routing.
* **Balad / Parsimap**
  * **Free Tier:** Free starter quota (Balad); Paid (Parsimap).
  * **Account Required:** Yes.
  * **Notes:** Local POIs and municipal GIS.

## Russia & CIS (`RU`, `BY`, `KZ`)
* **Yandex Maps (MapKit)**
  * **Free Tier:** Yes (up to 1,000 DAU for non-commercial apps).
  * **Account Required:** Yes.
  * **Notes:** Deep Russia/CIS coverage; commercial license required for paid or high-DAU apps.
* **2GIS**
  * **Free Tier:** Free demo key; Paid packages.
  * **Account Required:** Yes.
  * **Notes:** Building-entrance and indoor navigation.

## Vietnam (`VN`)
* **Vietmap**
  * **Free Tier:** Yes (60,000 transactions on signup, no card required).
  * **Account Required:** Yes.
  * **Notes:** Detailed ward/alley (*hẻm*) addressing and traffic data.
* **Goong**
  * **Free Tier:** Yes ($100 starter credit).
  * **Account Required:** Yes.
  * **Notes:** Google-compatible REST API.

## India (`IN`)
* **MapmyIndia (Mappls)**
  * **Free Tier:** Yes (free starter tier).
  * **Account Required:** Yes.
  * **Notes:** Hyper-local eLoc and house-level geocoding.
* **Ola Maps**
  * **Free Tier:** Yes (high monthly developer allowance).
  * **Account Required:** Yes.
  * **Notes:** Built on OSM and ride-hailing telemetry.

## Japan (`JP`)
* **Yahoo! Japan Maps (YOLP) / ZENRIN**
  * **Free Tier:** Limited / Paid.
  * **Account Required:** Yes (Japanese Yahoo! ID or corporate registration).
  * **Notes:** Detailed block addressing and train station exits.

## Cuba, Syria & North Korea (`CU`, `SY`, `KP`)
* **Self-hosted OSM + MapLibre + OSRM**
  * **Free Tier:** Free (open-source).
  * **Account Required:** No.
  * **Notes:** No major commercial local APIs; Google Maps Platform is prohibited.

## Routing Pattern

Route by `ISO 3166-1 alpha-2` country code:
* `CN` → Amap / Baidu
* `KR` → Naver / Kakao
* `IR` → Neshan / Balad
* `VN` → Goong / Vietmap
* `RU` / `BY` / `KZ` → Yandex / 2GIS
* `CU` / `SY` / `KP` → Self-hosted OSM (Nominatim + OSRM)
* `Default (Global)` → Google Maps, Mapbox, MapTiler/Geoapify, or OSM
