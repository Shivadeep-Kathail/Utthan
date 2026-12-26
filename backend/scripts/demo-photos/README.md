# Demo campaigns

`scripts/demoCampaigns.js` creates ten made-up campaigns with donations, pledges and participants in a database on your own computer. It refuses to run in production, and with a database anywhere else.

## Photos

Put one photo for each campaign into this folder, with these names. `.jpg`, `.jpeg`, `.png` and `.webp` work, up to 5 MB. A campaign without a photo is created anyway. After adding photos, run the script again.

Use landscape photos, at least 1200 pixels wide, with the main thing in the middle: cards cut them to 3:2, the campaign page to 4:3. Avoid faces that can be recognised, and names or logos of real organisations.

| File                  | Campaign                               | What it should show                                                    |
| --------------------- | -------------------------------------- | ---------------------------------------------------------------------- |
| `mobile-clinic.jpg`   | A mobile clinic for riverside villages | A plain white van on a village road, if possible near a river          |
| `weekend-tutors.jpg`  | Weekend tutors for school children     | Notebooks and pencils on a table, a hand pointing at an exercise       |
| `bicycle-repair.jpg`  | Repair day for old bicycles            | A bicycle upside down, with hands or tools at a wheel                  |
| `sewing-workshop.jpg` | Sewing machines for a women's workshop | Hands guiding colourful cloth through a sewing machine                 |
| `winter-blankets.jpg` | Winter blankets for night shelters     | Folded woollen blankets in a stack                                     |
| `reading-corner.jpg`  | A reading corner for the neighbourhood | A small bookshelf in a bright room, with cushions or low chairs        |
| `animal-shelter.jpg`  | A new roof for the animal shelter      | Dogs or cows resting under a simple roof                               |
| `lake-clean-up.jpg`   | Morning clean-up at the lake           | People with sacks at the shore of a lake, from far away or from behind |
| `dry-rations.jpg`     | Dry rations after the storm            | Rice, lentils and bottles of oil, in sacks or bowls                    |
| `raincoats.jpg`       | Raincoats for the walk to school       | Colourful children's raincoats on hooks, or puddles and rubber boots   |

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
DATABASE='mongodb://127.0.0.1:27018/utthan?replicaSet=utthan' npm start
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
