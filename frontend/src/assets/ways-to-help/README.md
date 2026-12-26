# Photos of the four ways to help

| Files | Panel | What is on it | Source | Photographer | Licence |
|---|---|---|---|---|---|
| `fundraising-*` | Give money | A lesson in a village classroom | [Pexels 35152622](https://www.pexels.com/photo/rural-classroom-with-children-learning-in-india-35152622/) | TEGHRA DACCHIN TOLA | [Pexels](https://www.pexels.com/license/) |
| `participation-*` | Give time | Picking up litter in a park | [Pexels 39038089](https://www.pexels.com/photo/volunteers-cleaning-park-during-community-event-39038089/) | Galib Rahman Nadim | [Pexels](https://www.pexels.com/license/) |
| `goods-donation-*` | Give goods | Two hands holding out a tin full of rice | [Pexels 31679144](https://www.pexels.com/photo/hands-holding-tin-of-rice-in-traditional-clothes-31679144/) | Defrino Maasy | [Pexels](https://www.pexels.com/license/) |
| `community-drive-*` | Join a community drive | Women cooking together outdoors | [Pexels 29115494](https://www.pexels.com/photo/traditional-outdoor-cooking-in-rural-setting-29115494/) | Ansh Yati | [Pexels](https://www.pexels.com/license/) |

The licence, read on 26 December 2026: free to use and to edit, without having to name the photographer.
The photos must not suggest that the people or brands in them support Utthan, so the text on a panel
never talks about who is in the photo.

Each photo is there twice, 640 and 1280 pixels wide. To replace one, keep the names of its two files,
and set its `crop` in `src/components/home/WaysToHelp.jsx`:

    cwebp -metadata none -q 74 -resize 1280 0 photo.jpg -o fundraising-1280.webp
