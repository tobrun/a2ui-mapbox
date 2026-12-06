// Writes the catalog document next to the compiled module, so it can be served and loaded as plain JSON.
import { writeFileSync } from "node:fs";
import { mapboxCatalogDocument } from "../dist/index.js";

writeFileSync(
  new URL("../dist/catalog.json", import.meta.url),
  `${JSON.stringify(mapboxCatalogDocument(), null, 2)}\n`,
);
console.log("wrote dist/catalog.json");
