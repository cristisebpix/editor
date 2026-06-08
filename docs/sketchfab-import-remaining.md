# Sketchfab import — remaining catalog items

Generated: 2026-06-04

## Manual URL paste (recommended)

Paste URLs into `.tmp/sketchfab-furniture/manual-urls.txt` (or send them in chat). Then run:

```powershell
cd frontend/pascal-editor
$env:SKETCHFAB_MANUAL='1'
node scripts/prepare-sketchfab-furniture.mjs
```

**Supported line formats:**

```text
# Replace existing catalog item (use id from tables below)
tv-stand: https://sketchfab.com/3d-models/...

# Add NEW item not in catalog yet
+ furniture | Modern Armchair | https://sketchfab.com/3d-models/...
+ outdoor | Garden Bench | https://sketchfab.com/3d-models/...
+ kitchen | https://sketchfab.com/3d-models/...

# Bare URL — new item, category defaults to furniture
https://sketchfab.com/3d-models/...
```

For new items I will: download, run the pipeline, pick id/name/tags/category, append to `catalog-items.tsx`, and generate assets under `public/items/<id>/`.

Valid categories: `furniture`, `appliance`, `kitchen`, `bathroom`, `outdoor`, `window`, `door`.

---

**79 items** still need a proper Sketchfab import (colored materials, Meshopt compression, `ATTRIBUTION.md`, catalog sync).

| Status | Count |
|--------|------:|
| Grey Pascal placeholder GLB (~7–10 KB) | 45 |
| Local GLB without Sketchfab attribution | 15 |
| Draco-compressed GLB (needs re-import) | 10 |
| No local GLB (Supabase only) | 9 |

## By category

### appliance (22)

| ID | Name | Status |
|----|------|--------|
| `ac-block` | AC block | Draco-compressed GLB (needs re-import) |
| `air-conditioning` | Air Conditioning | Grey Pascal placeholder GLB (~7–10 KB) |
| `alarm-keypad` | Alarm Keypad | Draco-compressed GLB (needs re-import) |
| `ceiling-fan` | Ceiling fan | Draco-compressed GLB (needs re-import) |
| `coffee-machine` | Coffee Machine | Grey Pascal placeholder GLB (~7–10 KB) |
| `computer` | Computer | Grey Pascal placeholder GLB (~7–10 KB) |
| `dishwasher-movn72ls` | Dishwasher | No local GLB (Supabase only) |
| `electric-panel` | Electric Panel | Draco-compressed GLB (needs re-import) |
| `ev-wall-charger` | Ev-wall-charger | Local GLB without Sketchfab attribution |
| `exit-sign` | Exit Sign | Draco-compressed GLB (needs re-import) |
| `fire-detector` | Fire Detector | Draco-compressed GLB (needs re-import) |
| `hydrant` | Hydrant | Grey Pascal placeholder GLB (~7–10 KB) |
| `iron` | Iron | Grey Pascal placeholder GLB (~7–10 KB) |
| `kettle` | Kettle | Grey Pascal placeholder GLB (~7–10 KB) |
| `power-outlet-moa09g0o` | Power Outlet | No local GLB (Supabase only) |
| `sewing-machine` | Sewing Machine | Grey Pascal placeholder GLB (~7–10 KB) |
| `smoke-detector` | Smoke Detector | Draco-compressed GLB (needs re-import) |
| `sprinkler` | Sprinkler | Draco-compressed GLB (needs re-import) |
| `stereo-speaker` | Stereo Speaker | Grey Pascal placeholder GLB (~7–10 KB) |
| `television` | Television | Grey Pascal placeholder GLB (~7–10 KB) |
| `thermostat` | Thermostat | Draco-compressed GLB (needs re-import) |
| `toaster` | Toaster | Grey Pascal placeholder GLB (~7–10 KB) |

### bathroom (10)

| ID | Name | Status |
|----|------|--------|
| `shower-angle` | Angle Shower | Local GLB without Sketchfab attribution |
| `bathroom-sink` | Bathroom Sink | Grey Pascal placeholder GLB (~7–10 KB) |
| `bathtub` | Bathtub | Grey Pascal placeholder GLB (~7–10 KB) |
| `drying-rack` | Drying Rack | Grey Pascal placeholder GLB (~7–10 KB) |
| `laundry-bag` | Laundry Bag | Grey Pascal placeholder GLB (~7–10 KB) |
| `shower-rug` | Shower Rug | Grey Pascal placeholder GLB (~7–10 KB) |
| `shower-square` | Squared Shower | Local GLB without Sketchfab attribution |
| `toilet` | Toilet | Grey Pascal placeholder GLB (~7–10 KB) |
| `toilet-paper` | Toilet Paper | Grey Pascal placeholder GLB (~7–10 KB) |
| `washing-machine` | Washing Machine | Grey Pascal placeholder GLB (~7–10 KB) |

### furniture (18)

| ID | Name | Status |
|----|------|--------|
| `barbell` | Barbell | Local GLB without Sketchfab attribution |
| `barbell-stand` | Barbell Stand | Local GLB without Sketchfab attribution |
| `books` | Books | No local GLB (Supabase only) |
| `ceiling-lamp` | Ceiling Lamp | Grey Pascal placeholder GLB (~7–10 KB) |
| `coat-rack` | Coat Rack | Grey Pascal placeholder GLB (~7–10 KB) |
| `column` | Column | Grey Pascal placeholder GLB (~7–10 KB) |
| `easel` | Easel | Local GLB without Sketchfab attribution |
| `ironing-board` | Ironing Board | Grey Pascal placeholder GLB (~7–10 KB) |
| `livingroom-chair` | Livingroom Chair | Grey Pascal placeholder GLB (~7–10 KB) |
| `office-table` | Office Table | No local GLB (Supabase only) |
| `piano` | Piano | Local GLB without Sketchfab attribution |
| `picture` | Picture | Grey Pascal placeholder GLB (~7–10 KB) |
| `recessed-light` | Recessed Light | Local GLB without Sketchfab attribution |
| `rectangular-carpet` | Rectangular Carpet | No local GLB (Supabase only) |
| `round-carpet` | Round Carpet | Grey Pascal placeholder GLB (~7–10 KB) |
| `single-bed` | Single Bed | Grey Pascal placeholder GLB (~7–10 KB) |
| `toy` | Toy | No local GLB (Supabase only) |
| `tv-stand` | TV Stand | No local GLB (Supabase only) |

### kitchen (14)

| ID | Name | Status |
|----|------|--------|
| `cutting-board` | Cutting Board | Local GLB without Sketchfab attribution |
| `fridge` | Fridge | Grey Pascal placeholder GLB (~7–10 KB) |
| `fruits` | Fruits | Grey Pascal placeholder GLB (~7–10 KB) |
| `frying-pan` | Frying Pan | Local GLB without Sketchfab attribution |
| `hood` | Hood | Grey Pascal placeholder GLB (~7–10 KB) |
| `kitchen` | Kitchen | Grey Pascal placeholder GLB (~7–10 KB) |
| `wooden-kitchen-bar-moa2hhh4` | Kitchen Bar | No local GLB (Supabase only) |
| `kitchen-cabinet` | Kitchen Cabinet | Local GLB without Sketchfab attribution |
| `kitchen-counter` | Kitchen Counter | Grey Pascal placeholder GLB (~7–10 KB) |
| `kitchen-shelf` | Kitchen Shelf | Grey Pascal placeholder GLB (~7–10 KB) |
| `kitchen-utensils` | Kitchen Utensils | Local GLB without Sketchfab attribution |
| `microwave` | Microwave | Grey Pascal placeholder GLB (~7–10 KB) |
| `stove` | Stove | Grey Pascal placeholder GLB (~7–10 KB) |
| `wine-bottle` | Wine Bottle | Grey Pascal placeholder GLB (~7–10 KB) |

### outdoor (15)

| ID | Name | Status |
|----|------|--------|
| `1967-chevrolet-camaro-moa24wsf` | 1967 Chevrolet Camaro | No local GLB (Supabase only) |
| `ball` | Ball | Grey Pascal placeholder GLB (~7–10 KB) |
| `basket-hoop` | Basket Hoop | Grey Pascal placeholder GLB (~7–10 KB) |
| `bush` | Bush | Grey Pascal placeholder GLB (~7–10 KB) |
| `fir-tree` | Fir | Grey Pascal placeholder GLB (~7–10 KB) |
| `outdoor-playhouse` | Outdoor Playhouse | Local GLB without Sketchfab attribution |
| `palm` | Palm | Local GLB without Sketchfab attribution |
| `parking-spot` | Parking Spot | Draco-compressed GLB (needs re-import) |
| `patio-umbrella` | Patio Umbrella | Grey Pascal placeholder GLB (~7–10 KB) |
| `pillar` | Pillar | Grey Pascal placeholder GLB (~7–10 KB) |
| `scooter` | Scooter | Grey Pascal placeholder GLB (~7–10 KB) |
| `skate` | Skate | Grey Pascal placeholder GLB (~7–10 KB) |
| `sunbed` | Sunbed | Grey Pascal placeholder GLB (~7–10 KB) |
| `tesla` | Tesla Model Y | Local GLB without Sketchfab attribution |
| `tree` | Tree | Grey Pascal placeholder GLB (~7–10 KB) |

## Flat ID list (79)

Use with the importer when Sketchfab rate limits have reset:

```powershell
cd frontend/pascal-editor
$env:SKETCHFAB_ONLY_IDS='ac-block,air-conditioning,alarm-keypad,ceiling-fan,coffee-machine,computer,dishwasher-movn72ls,electric-panel,ev-wall-charger,exit-sign,fire-detector,hydrant,iron,kettle,power-outlet-moa09g0o,sewing-machine,smoke-detector,sprinkler,stereo-speaker,television,thermostat,toaster,shower-angle,bathroom-sink,bathtub,drying-rack,laundry-bag,shower-rug,shower-square,toilet,toilet-paper,washing-machine,barbell,barbell-stand,books,ceiling-lamp,coat-rack,column,easel,ironing-board,livingroom-chair,office-table,piano,picture,recessed-light,rectangular-carpet,round-carpet,single-bed,toy,tv-stand,cutting-board,fridge,fruits,frying-pan,hood,kitchen,wooden-kitchen-bar-moa2hhh4,kitchen-cabinet,kitchen-counter,kitchen-shelf,kitchen-utensils,microwave,stove,wine-bottle,1967-chevrolet-camaro-moa24wsf,ball,basket-hoop,bush,fir-tree,outdoor-playhouse,palm,parking-spot,patio-umbrella,pillar,scooter,skate,sunbed,tesla,tree'
node scripts/prepare-sketchfab-furniture.mjs
```

Or import one item at a time:

```powershell
$env:SKETCHFAB_ONLY_IDS='tv-stand'
node scripts/prepare-sketchfab-furniture.mjs
```

## All IDs (one per line)

```
ac-block
air-conditioning
alarm-keypad
ceiling-fan
coffee-machine
computer
dishwasher-movn72ls
electric-panel
ev-wall-charger
exit-sign
fire-detector
hydrant
iron
kettle
power-outlet-moa09g0o
sewing-machine
smoke-detector
sprinkler
stereo-speaker
television
thermostat
toaster
shower-angle
bathroom-sink
bathtub
drying-rack
laundry-bag
shower-rug
shower-square
toilet
toilet-paper
washing-machine
barbell
barbell-stand
books
ceiling-lamp
coat-rack
column
easel
ironing-board
livingroom-chair
office-table
piano
picture
recessed-light
rectangular-carpet
round-carpet
single-bed
toy
tv-stand
cutting-board
fridge
fruits
frying-pan
hood
kitchen
wooden-kitchen-bar-moa2hhh4
kitchen-cabinet
kitchen-counter
kitchen-shelf
kitchen-utensils
microwave
stove
wine-bottle
1967-chevrolet-camaro-moa24wsf
ball
basket-hoop
bush
fir-tree
outdoor-playhouse
palm
parking-spot
patio-umbrella
pillar
scooter
skate
sunbed
tesla
tree
```

## After import completes

```powershell
$env:SKETCHFAB_SYNC_CATALOG='1'; node scripts/prepare-sketchfab-furniture.mjs
$ids = node scripts/list-local-catalog-ids.mjs
node scripts/render-item-thumbnails.mjs @ids
node scripts/audit-catalog-materials.mjs
```
