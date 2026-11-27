# A map plugin: a library, its CSS and pictures from the web

A worked example for [docs/PLUGINS.md](../../../docs/PLUGINS.md), one step past the clock in
[tools/plugin-starter](../../plugin-starter): places on a map, drawn with
[Leaflet](https://leafletjs.com) and [OpenStreetMap](https://www.openstreetmap.org) tiles.

````
~~~ selfscribe
use markdown
block  ``` map ... ```  -> map  verbatim
~~~
# Where to eat

```map
Café on the pier, 38.7075, -9.1364
The market, 38.7131, -9.1453
```
````

Each line is a place: a name, then latitude and longitude. `center: LAT, LNG` and `zoom: 14`
are optional. Where the plugin is not installed, the block reads as the list of places.

## Build and try it

```
npm install
npm test             # the block's text is read the same way the plugin reads it
npm run build        # dist/map.js, Leaflet and its CSS inside
```

Then install `dist/map.js`: in the desktop app, **Tools › Manage plugins… › Plugins folder**,
drop it in and press **Reload**; on the web, **Install a plugin…** and pick the file. Its
**Add to this document** writes the rule above.

## What it shows

- **A library from npm.** `import L from "leaflet"` is bundled into the one file by
  `npm run build`; the app never loads anything else.
- **The library's CSS.** `leaflet.css` is imported as text (`?raw`) and given as the plugin's
  `css`, which the app adds to the page once. Markers are drawn as circles, so Leaflet's
  marker pictures are not needed.
- **Pictures from the web.** The map tiles come from `tile.openstreetmap.org`. The desktop app
  allows https pictures; on a website of your own, allow them in the Content-Security-Policy
  (`img-src https:`) and follow the tile server's
  [usage policy](https://operations.osmfoundation.org/policies/tiles/) (heavy use needs your
  own tiles).
- **Clean-up.** `hydrate` returns a function that removes the map and stops watching its size;
  the app calls it when the block is redrawn or goes away.
- **Plain words for mistakes.** Lines that are not places are listed under the map, instead of
  being dropped in silence.
