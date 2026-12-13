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
