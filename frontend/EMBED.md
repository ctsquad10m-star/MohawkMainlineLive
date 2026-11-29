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

The map refreshes once per minute. `backend/update.py` must remain running so that `data/trains.json` is refreshed from Amtraker and `data/freight.json` continues to be created only from the Heritage Units collector.
