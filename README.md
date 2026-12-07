# Feathers at Risk

**Can a bird's traits determine its extinction risk?**

An interactive explorable explanation for **DSC 106 (Data Visualization)** at UC San Diego examining ~10,900 living bird species to separate the effect of **shared family ancestry** from **individual traits** like body mass and island-only breeding.

**Team Pirate Token:** Connor Day · Ethan Dam · Sophie Xie  
**Live site:** https://sop-xie.github.io/feathers-at-risk/

---

## What's Inside

1. **Bird Cards (`js/cards.js`)** — Pick a bird card to follow through the story (default: the Shoebill).
2. **Scrollytelling (`js/story.js`)** — Animated dot transitions showing that ~1 in 8 bird species is threatened, why body size mostly reflects family differences, and why island-only breeding raises risk even within families.
3. **Interactive Bird Atlas (`js/atlas.js`, `js/profile.js`)** — Zoomable D3 circle pack (`Orders → Families → Species`) with trait filters, live search, guided family shortcuts, hover thumbnails, and species profile modals with Wikimedia Commons photos and zoomable GBIF range maps.

## Running Locally

This is a static site (vanilla HTML/CSS/ES modules + D3.js via CDN). Serve the repo folder with any local HTTP server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000 (or http://localhost:8000/#atlas-intro to jump straight to the atlas).

## Project Structure

```text
.
├── index.html          # Main page (cards, scrollytelling, atlas, data notes)
├── css/
│   ├── style.css       # Base layout and atlas styles
│   ├── story.css       # Scrollytelling layout and transitions
│   ├── cards.css       # Opening bird card deck
│   ├── profile.css     # Species profile modal and map styles
│   └── theme.css       # Olive handheld pixel theme overrides
├── js/
│   ├── cards.js        # Card selection flow and feature-bird event
│   ├── story.js        # Canvas + SVG scrollytelling scenes
│   ├── atlas.js        # Zoomable D3 circle pack, filters, search, tooltips
│   ├── profile.js      # Species modal, Wikimedia photos, GBIF tile map
│   ├── names.js        # Common names for bird orders and families
│   ├── pager.js        # Page-snapping scroll controller for the story
│   └── flicks.js       # Trackpad flick detection for pager.js
├── data/
│   ├── birds_atlas.csv       # Processed dataset used by the site
│   ├── birds_merged.csv      # Merged AVONET + BIRDBASE table
│   └── species_name_fixes.csv
├── scripts/
│   ├── build_merged.py       # Joins raw AVONET and BIRDBASE tables
│   └── prepare_data.py       # Generates birds_atlas.csv
└── assets/             # Local bird photos
```

## Data Sources

- **AVONET** — Tobias et al. (2022), *Ecology Letters* 25, 581–597 (morphological, ecological, and geographical traits)
- **BIRDBASE** — Şekercioğlu et al. (2025), *Scientific Data* 12, 1558 (2024 IUCN Red List status, island breeding, life-history traits)
- **IUCN Red List (2024)** — Conservation status categories
- **GBIF & Wikimedia Commons** — Live occurrence density maps and freely licensed species photos
