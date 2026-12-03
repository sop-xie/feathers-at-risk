# Feathers at Risk

**Can a bird's traits determine its extinction risk?**

A scrolling visual story about all 10,922 living bird species, followed by an
interactive atlas. It starts with one bird, the shoebill, and asks whether birds
are threatened because of their traits (size, islands, habitat) or because of the
family they belong to.

DSC 106 final project, UC San Diego.

## Preview

Screenshots, in story order, for anyone who doesn't want to run the site.

**Title page**
![Title page with the shoebill](screenshots/01-title.png)

**About 1 in 8 bird species is threatened with extinction**
![Every species sorted by Red List status](screenshots/02-status.png)

**The danger isn't spread evenly across families**
![Each circle is a family, with its threatened species in red](screenshots/03-families.png)

**Seabirds are in the most trouble**
![Share threatened by habitat](screenshots/04-habitat.png)

**Bigger birds are threatened more often**
![Share threatened by body weight](screenshots/05-weight.png)

**Size looks risky, but often it's the family**
![Three families, species lined up from lightest to heaviest](screenshots/06-weight-by-family.png)

**Breeding only on islands raises the risk, even among close relatives**
![Three families split by where they breed](screenshots/07-islands-by-family.png)

**Risks stack up**
![Share threatened by number of high-risk traits](screenshots/08-traits.png)

**The atlas: explore every family yourself**
![Zoomable atlas of bird families](screenshots/09-atlas.png)

## Run it locally

The site is plain HTML, CSS and JavaScript, so there's no build step. It does need
a local server: opening `index.html` directly won't load the data.

```bash
git clone https://github.com/sop-xie/feathers-at-risk.git
cd feathers-at-risk
python -m http.server 8000
```

Then open http://localhost:8000. On Windows, use `py` if `python` isn't found.

## Data

AVONET (Tobias et al., 2022), BIRDBASE (Şekercioğlu et al., 2025) and the IUCN Red
List (2024). Threatened means Vulnerable, Endangered or Critically Endangered.
