// Versienummer van de tool, uit package.json (zodat het maar op één plek staat).

import { readFileSync } from "node:fs";

export const VERSION: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
