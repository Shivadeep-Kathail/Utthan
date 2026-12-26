# Photos of the four ways to help

| Files | Panel | What is on it | Source | Photographer | Licence |
|---|---|---|---|---|---|
| `fundraising-*` | Give money | A doctor examining an older patient | [Pexels 18870282](https://www.pexels.com/photo/young-female-doctor-examining-a-senior-patient-18870282/), cropped to 3:2 without the clinic's poster | World Sikh Organization of Canada | [Pexels](https://www.pexels.com/license/) |
| `participation-*` | Give time | Picking up litter in a park | [Pexels 39038089](https://www.pexels.com/photo/volunteers-cleaning-park-during-community-event-39038089/) | Galib Rahman Nadim | [Pexels](https://www.pexels.com/license/) |
| `goods-donation-*` | Give goods | Two hands holding out a tin full of rice | [Pexels 31679144](https://www.pexels.com/photo/hands-holding-tin-of-rice-in-traditional-clothes-31679144/) | Defrino Maasy | [Pexels](https://www.pexels.com/license/) |
| `community-drive-*` | Join a drive | Four people planting a tree together | [Pexels 41026454](https://www.pexels.com/photo/community-tree-planting-in-indonesia-for-reforestation-41026454/), cropped to 3:2 | Andry Sasongko | [Pexels](https://www.pexels.com/license/) |

The licence, read on 27 December 2026: free to use and to edit, without having to name the photographer.
The photos must not suggest that the people or brands in them support Utthan, so the text on a panel
never talks about who is in the photo.

Each photo is there twice, 640 and 1280 pixels wide. To replace one, keep the names of its two files,
and set its `crop` in `src/components/home/WaysToHelp.jsx`:

    cwebp -metadata none -q 74 -resize 1280 0 photo.jpg -o fundraising-1280.webp
