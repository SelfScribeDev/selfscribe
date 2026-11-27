// What a `map` block says, read without any library (so it can be tested on its own):
//
//   ```map
//   center: 38.7223, -9.1393
//   zoom: 14
//   Café on the pier, 38.7075, -9.1364
//   The market, 38.7131, -9.1453
//   ```
//
// `center` and `zoom` are optional (the places decide them); every other line is a place: a
// name, then latitude and longitude. Lines that do not read are listed, so the block can say
// which ones it skipped.

/**
 * @typedef {{ name: string, lat: number, lng: number }} Place
 * @typedef {{ center: [number, number] | null, zoom: number | null, places: Place[], skipped: string[] }} MapSpec
 */

const NUMBER = /^-?\d+(\.\d+)?$/;

/** @param {string} a @param {string} b @returns {[number, number] | null} */
function point(a, b) {
  const lat = a.trim();
  const lng = b.trim();
  if (!NUMBER.test(lat) || !NUMBER.test(lng)) return null;
  const y = Number(lat);
  const x = Number(lng);
  return Math.abs(y) <= 90 && Math.abs(x) <= 180 ? [y, x] : null;
}

/** @param {string} text @returns {MapSpec} */
export function parseMap(text) {
  /** @type {MapSpec} */
  const spec = { center: null, zoom: null, places: [], skipped: [] };
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const setting = /^(center|zoom)\s*:\s*(.*)$/i.exec(line);
    if (setting) {
      const [, key, value] = setting;
      if (key.toLowerCase() === "zoom" && /^\d{1,2}$/.test(value.trim())) spec.zoom = Math.min(19, Number(value.trim()));
      else if (key.toLowerCase() === "center") {
        const [a = "", b = ""] = value.split(",");
        const p = point(a, b);
        if (p) spec.center = p;
        else spec.skipped.push(line);
      } else spec.skipped.push(line);
      continue;
    }
    // A place: the last two comma-separated parts are the position; the rest is its name.
    const parts = line.split(",");
    const p = parts.length >= 3 ? point(parts[parts.length - 2], parts[parts.length - 1]) : null;
    if (p) spec.places.push({ name: parts.slice(0, -2).join(",").trim(), lat: p[0], lng: p[1] });
    else spec.skipped.push(line);
  }
  return spec;
}
