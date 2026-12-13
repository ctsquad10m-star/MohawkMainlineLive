# Mohawk Mainline Live full-page embed

Publish the complete `frontend` directory through GitHub Pages. In Google Sites, use **Insert → Embed → By URL** and enter:

https://ctsquad10m-star.github.io/MohawkMainlineLive/map-embed.html

Resize the embed to give the map and navigation as much height as possible; allow at least 650 px when practical. The six-button navigation stays within the embed: Train timer, Cameras, Map, Trains, Train log, Settings. The Trains page contains active map trains. The Train Log page (`#train-log`) embeds the Google Sheets read-only HTML views in two stacked cards: Utica first (sheet tab `794832406`), then Fairport. The frames have responsive widths, their own spreadsheet scrolling, and lazy loading; each card also links to the original sheet in a new tab. Google Sheets controls the embedded document's layout and sharing permissions. The YouTube, TikTok, and Broadcastify links open their external sites in a new tab.

For a custom HTML embed, use:

```html
<iframe
  src="https://ctsquad10m-star.github.io/MohawkMainlineLive/map-embed.html"
  title="Mohawk Mainline Live"
  width="100%"
  height="700"
  loading="lazy"
  allow="fullscreen"
  style="border:0; display:block">
</iframe>
```

The map checks Amtraker directly once per minute for passenger trains with Utica on their station list. It also checks `data/heritage_raw.json`, refreshed and published by the existing GitHub Actions workflow. Checking the file does not make old reports current: the map shows the source snapshot and individual sighting times.

`data/heritage-corridors.geojson` contains selected railroad geometry from the [FRA/BTS North American Rail Network](https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_North_American_Rail_Network_Lines/FeatureServer/0). The NYS&W additions cover New York, New Jersey, and Pennsylvania using the NYSW and CNYK reporting marks in the dataset's railroad owner and trackage rights fields. This includes the Central New York Railroad portion of the Southern Tier. Reports within approximately one mile of a selected segment are shown as possible corridor sightings when their locomotive reporting mark identifies NYS&W, CSX, Amtrak, or BNSF. Other and unidentified locomotive railroads are excluded, as are train symbols explicitly identifying another recognized operator. Proximity alone cannot identify the track. The geometry is a static snapshot and should be periodically checked for changed railroad operations.

The western camera areas use the CSX Erie West line beside Lake Shore Railway Museum in North East, Pennsylvania, the Cleveland Short Line at Berea, and the Willard line through Fostoria. On December 12, 2026, 15 FRA/BTS segments were added for the Fostoria junction and Pemberville connection north toward the Toledo area. These use the existing corridor style and proximity matching. **Map controls → Fit Ohio / PA railcams** frames Berea, Fostoria, and the museum. The four-railroad filter applies to each individual report before markers, counts, notifications, and the Trains-tab directory are built, including mixed report groups. Route geometry remains available.

The small **Search** control at the map's top left opens town and city lookup. Enter a name, optionally with a state, and press Enter or **Go**; choosing a result centers the map and adds a small location dot. Search uses [Photon](https://github.com/komoot/photon)'s public service with OpenStreetMap data. Requests occur only on submission, with up to 30 queries cached per map session, cancellation of superseded requests, and a ten-second timeout. The endpoint can be changed through `data-geocoder-url` on `placeSearchForm` if a dedicated provider is needed. The panel supports keyboard navigation, Escape, outside-tap dismissal, light mode, and reduced motion.

**Favorite trains** in Trains filters sightings to followed locomotives. Use **Follow unit** on a Heritage Units card, or **Manage favorites** to enter a reporting mark and unit number before a sighting appears. CSXT/CSX, AMTK/Amtrak, NYSW/NYS&W and BNSF are supported. Standard live Amtrak train numbers are services, not locomotive identities, and are not used for favorites. Up to 100 followed units are saved in local storage in the current browser; Google Sites/browser storage restrictions can limit persistence. There is no account synchronization.

Favorite cards and map markers are highlighted; new favorite reports get an additional highlight for ten minutes after detection. **Settings → Favorite locomotive alerts** is independent of general Heritage Units alerts and enabled by default. In-app alerts require the site to remain open, an updated source snapshot, and a new report timestamp within the last 24 hours. The first successful report load establishes a baseline without alerting on existing sightings; re-following or re-enabling alerts does not replay reports already seen during that visit. No background push subscription or system notification permission is required.

Favorite alerts are limited to approximately one mile from the selected CSX/Conrail main-route geometry from North East, PA, through Buffalo, Rochester, Syracuse, Utica and Selkirk, down the River Line and its terminal connections to South Kearny, NJ. Western Ohio/Erie extensions, the Massena and Boston branches, and NYS&W branches do not qualify. Endpoints include roughly a mile of tolerance. Nearby parallel tracks cannot be distinguished from sighting coordinates alone; these alerts describe reported locations and do not establish a live position or an intended destination. Geometry selection and report freshness/deduplication are in `favorite-locomotives-core.js`; the existing minute-by-minute map refresh supplies reports without adding another polling loop.

Phone push enrollment uses the OneSignal **Typical Site** configuration for public App ID `f736e3f4-32bf-4739-8fbc-8a43c8f54fde`. In Settings, **Connect phone notifications** loads the SDK on demand and mounts the configured custom-link subscription control. The SDK is never initialized inside the Google Sites iframe; a direct-page link is shown instead. iPhone/iPad browser tabs show Home Screen instructions, and the manifest opens the site as a standalone web app with the existing Mohawk Mainline avatar. Subscriptions, permission status and delivery are specific to that browser/device; the Home Screen app has its own storage.

The dashboard Site URL must be the origin `https://ctsquad10m-star.github.io`. Set the service worker directory and registration scope to `/MohawkMainlineLive/push/onesignal/`, the main filename to `OneSignalSDKWorker.js`, and the updater filename to `OneSignalSDKUpdaterWorker.js`. Both files import the v16 OneSignal worker. Typical Site reads these paths from the dashboard, so the frontend init uses only the App ID. Keep these URLs stable after users subscribe. The default notification icon can use `https://ctsquad10m-star.github.io/MohawkMainlineLive/icons/icon-256.png`.

This deployment enables device enrollment and dashboard test messages only. No private OneSignal sending key is included in the site. Automatic favorite-unit phone alerts still require a secure sender, subscription-linked preferences, and persistent server-side report deduplication; the current in-app alert preferences do not yet control background push delivery. Complete a test on a physical device before claiming lock-screen delivery works.

If phone permission is granted but enrollment stalls, the setup checks subscription state for at most twenty seconds and offers **Finish subscribing** after ten seconds. That button calls OneSignal's `PushSubscription.optIn()` directly from the tap handler, preserving iPhone user activation. Enrollment is confirmed only when the SDK has a subscription ID, a push token and an opted-in state. A deliberate opt-out stays off. **Connection details** reports permission, Home Screen mode, worker state, native push channel and provider registration without exposing tokens or device IDs. Worker delivery still needs verification on the user's physical phone.
