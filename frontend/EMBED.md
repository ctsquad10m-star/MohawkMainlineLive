# Mohawk Mainline live-map embed

Publish the `frontend` directory (including its `data` directory) on the same web host, then add this iframe to the UCA page:

```html
<iframe
  src="/map-embed.html"
  title="Mohawk Mainline live train map"
  width="100%"
  height="650"
  loading="lazy"
  style="border:0; display:block">
</iframe>
```

The embedded map checks Amtraker directly once per minute for passenger trains with Utica on their station list. It also checks `data/heritage_raw.json`, which must be refreshed and published by the existing GitHub Actions workflow (or by the backend and the website host). Checking the file does not make old reports current: the map shows the source snapshot and individual sighting times.

`data/heritage-corridors.geojson` contains selected railroad geometry from the FRA/BTS North American Rail Network, retrieved in November 2026. Reports within approximately one mile of a selected segment are shown as possible corridor sightings; proximity does not identify the track or guarantee complete coverage. The underlying geometry is a static snapshot and should be periodically checked for changed railroad operations.
