// The bird table, fetched and parsed once for the whole page (atlas, story and cards all read it).
import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm";
export const birdRows = d3.csv("data/birds_atlas.csv");
