// Writes the catalog document as plain JSON: next to the compiled module for the package export, and to
// catalogs/maps/v1/catalog.json, the file the catalog id resolves to once committed.
import { writeFileSync } from "node:fs";
import { mapboxCatalogDocument } from "../dist/index.js";

const json = `${JSON.stringify(mapboxCatalogDocument(), null, 2)}\n`;
writeFileSync(new URL("../dist/catalog.json", import.meta.url), json);
writeFileSync(new URL("../../../catalogs/maps/v1/catalog.json", import.meta.url), json);
console.log("wrote dist/catalog.json and catalogs/maps/v1/catalog.json");
