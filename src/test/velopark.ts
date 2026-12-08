// The Velopark's folder, for the tests that check the editor against a real track's data (they skip where it is not there): TOP_RACE_VELOPARK_DIR, else
// techspeed-velopark beside the editor.
import { resolve } from "node:path";

export const VELOPARK = (process.env.TOP_RACE_VELOPARK_DIR || resolve(__dirname, "..", "..", "..", "techspeed-velopark")).split("\\").join("/");
