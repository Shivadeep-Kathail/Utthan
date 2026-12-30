# Demo campaigns

`scripts/demoCampaigns.js` creates ten made-up campaigns with donations, pledges and participants in a database on your own computer. It refuses to run in production, and with a database anywhere else.

## Photos

There is one photo for each campaign in this folder. To replace one, keep its name. `.jpg`, `.jpeg`, `.png` and `.webp` work, up to 5 MB. A campaign without a photo is created anyway. After changing photos, run the script again.

Use landscape photos, at least 1200 pixels wide, with the main thing in the middle: cards cut them to 3:2, the campaign page to 4:3. Avoid faces that can be recognised, and names or logos of real organisations.

| File                  | Campaign                               | What it shows                                      | Source                                                                                                                                | Photographer        |
| --------------------- | -------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `mobile-clinic.jpg`   | A mobile clinic for riverside villages | A white van on a dusty country road                | [Pexels 13381011](https://www.pexels.com/photo/white-van-on-dusty-road-13381011/)                                                     | Darya Grey_Owl      |
| `weekend-tutors.jpg`  | Weekend tutors for school children     | A hand pointing at an exercise in a notebook       | [Pexels 5905608](https://www.pexels.com/photo/crop-teacher-explaining-home-task-for-pupils-5905608/)                                  | Katerina Holmes     |
| `bicycle-repair.jpg`  | Repair day for old bicycles            | Hands working on a bicycle without its wheels      | [Pexels 38597832](https://www.pexels.com/photo/outdoor-bicycle-maintenance-with-cleaning-cloth-38597832/)                             | Yazid N             |
| `sewing-workshop.jpg` | Sewing machines for a women's workshop | A hand guiding cloth through an old sewing machine | [Pexels 40151678](https://www.pexels.com/photo/close-up-of-sewing-machine-in-katsina-nigeria-40151678/)                               | Umar Aliyu          |
| `winter-blankets.jpg` | Winter blankets for night shelters     | Rolled blankets in a pile                          | [Pexels 12440893](https://www.pexels.com/photo/photo-of-folded-blankets-lying-on-the-wooden-table-12440893/)                          | Melike B            |
| `reading-corner.jpg`  | A reading corner for the neighbourhood | Bookshelves above a bench with cushions            | [Pexels 13603107](https://www.pexels.com/photo/cosy-interior-with-bookshelf-and-fairy-lights-13603107/)                               | Dastan Khdir        |
| `animal-shelter.jpg`  | A new roof for the animal shelter      | Cows feeding under a long roof                     | [Pexels 12369706](https://www.pexels.com/photo/photograph-of-cows-eating-12369706/)                                                   | Bazidpuria Click    |
| `lake-clean-up.jpg`   | Morning clean-up at the lake           | People with sacks on the shore of a lake           | [Pexels 36713500](https://www.pexels.com/photo/volunteers-cleaning-beach-shoreline-at-sunset-36713500/)                               | Vitaly Gariev       |
| `dry-rations.jpg`     | Dry rations after the storm            | Rice in a sack, with a scoop                       | [Pexels 38781904](https://www.pexels.com/photo/close-up-of-raw-rice-with-metal-scoop-38781904/)                                       | Joaquin Reyes Ramos |
| `raincoats.jpg`       | Raincoats for the walk to school       | Rubber boots in a puddle                           | [Pexels 5792942](https://www.pexels.com/photo/person-in-red-jacket-and-blue-denim-jeans-wearing-red-boots-standing-on-water-5792942/) | Yan Krukau          |

The [licence](https://www.pexels.com/license/), read on 26 December 2026: free to use and to edit, without having to name the photographer. The photos must not suggest that the people or brands in them support Utthan.

Two photos are cut at the sides (`animal-shelter.jpg`, `lake-clean-up.jpg`), and the number plate in `mobile-clinic.jpg` is blurred.

## A database on your own computer

Donations and pledges need a MongoDB that runs as a replica set. This starts one of its own, next to any other MongoDB you have. Leave the terminal open while you use it:

```bash
mkdir -p ~/utthan-db && mongod --dbpath ~/utthan-db --port 27018 --bind_ip 127.0.0.1 --replSet utthan
```

Only the first time, in another terminal in `backend/`:

```bash
node -e "require('mongoose').connect('mongodb://127.0.0.1:27018/?directConnection=true').then((m) => m.connection.db.admin().command({ replSetInitiate: { _id: 'utthan', members: [{ _id: 0, host: '127.0.0.1:27018' }] } })).then(() => console.log('Ready'), console.error).finally(() => process.exit())"
```

An address given on the command line is used instead of the one in `config.env`, so that file can stay as it is.

## Create, look, remove

In `backend/`:

```bash
DATABASE='mongodb://127.0.0.1:27018/utthan?replicaSet=utthan' node scripts/demoCampaigns.js
```

Start the backend with the same database to see them:

```bash
DATABASE='mongodb://127.0.0.1:27018/utthan?replicaSet=utthan' npm run dev
```

Delete them again:

```bash
DATABASE='mongodb://127.0.0.1:27018/utthan?replicaSet=utthan' node scripts/demoCampaigns.js --remove
```

- Before it deletes anything, the script lists it and waits for you to type `yes`.
- If the database has other campaigns, it asks which of them are old test campaigns. It keeps all that you don't name.
- User accounts are never deleted. The made-up people stay after `--remove`, and are used again next time.
- To look around as one of them, take a name and the password from `scripts/demoData.js`. The address is the name with a dot, such as `leela.karunam@demo.example.com`. `demo.moderator@demo.example.com` can review campaigns.
- The numbers on the home page can be five minutes old. Restart the backend to see the new ones at once.
- Don't run `scripts/cleanImages.js --fix` with this database. The uploads folder is the same for all your databases, and it would delete the photos that only another one uses.
