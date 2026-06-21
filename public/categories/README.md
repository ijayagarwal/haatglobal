# Category hero images

Drop one image per category here, named **exactly** by the category slug
(`.jpg`, `.jpeg`, `.png`, or `.webp` all work). These render on `/c` and the
homepage category portals. Until a file exists for a slug, that card shows a
tinted monogram fallback.

After adding/replacing files, set them on the categories from the repo root:

```sh
# Windows PowerShell, with prod creds (same as a migration):
$env:DIRECT_URL = "<prod-pooler-session-url>"
npx tsx scripts/set-category-images.ts
Remove-Item Env:\DIRECT_URL
```

The script scans this folder and points each category's `heroImage` at the
matching file. Files must also be committed + pushed so the deployed site can
serve them.

## Expected filenames (the 12 active categories)

| Filename (slug)            | Category            | Suggested image                       |
| -------------------------- | ------------------- | ------------------------------------- |
| `handwoven-textiles.jpg`   | Handwoven Textiles  | Loom weaving / woven dupattas         |
| `apparel.jpg`              | Apparel             | Styled kurta + dupatta couple         |
| `heritage-home.jpg`        | Heritage Home       | Blue-pottery tablescape               |
| `spice-flavour.jpg`        | Spice & Flavour     | Pickles / spices in bowls             |
| `jewellery.jpg`            | Jewellery           | "Jewels of India" map                 |
| `art-craft.jpg`            | Art & Craft         | Madhubani painting                    |
| `wellness.jpg`             | Wellness            | Herbs + essential oils, mortar/pestle |
| `tea-coffee.jpg`           | Tea & Coffee        | Tea leaves + cup on the hills         |
| `leather-bags.jpg`         | Leather & Bags      | Embroidered leather sling bag         |
| `wood-stone.jpg`           | Wood & Stone        | Carved stone Ganesha                  |
| `metal-ware.jpg`           | Metal Ware          | Dhokra / brass figurines              |
| `paper-stationery.jpg`     | Paper & Stationery  | Handmade paper journals               |
