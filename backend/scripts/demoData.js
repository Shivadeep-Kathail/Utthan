/**
 * The made-up people and campaigns of scripts/demoCampaigns.js. Nobody here is
 * real, and neither is any of these appeals.
 *
 * It only says who gives what. All totals follow from that, because the script
 * lets everybody donate, pledge and join the way the website does.
 */
const { EMAIL_END } = require('../utils/demoAccounts');

exports.EMAIL_END = EMAIL_END;

// Of every demo account, to look around as one of them on your own computer.
// Everybody can read it here, so the live site has another one
exports.PASSWORD = 'demo-password';

exports.MODERATOR = 'Demo Moderator';

exports.PEOPLE = [
  // Organisers
  'Nandita Vaidyakar',
  'Farhan Mistriwal',
  'Leela Karunam',
  'Harpreet Sahiwal',
  'Devika Thakoria',
  'Tenzin Norlha',
  // They only give
  'Aarohi Deswala',
  'Bhavesh Kantaria',
  'Chitra Velankari',
  'Dhruv Patwalia',
  'Esha Mirajgaon',
  'Faizan Qadeeri',
  'Gauri Phatakwar',
  'Himanshu Rawatia',
  'Ira Sonowala',
  'Jatin Kherwala',
  'Kavya Ramanujapur',
  'Lokesh Bhatiyani',
  'Meenal Jogekar',
  'Neeraj Chauhaniya',
  'Oviya Selvaram',
  'Pranav Desikar',
  'Rehana Shaikhani',
  'Sagar Lokhandwar',
  'Tanvi Kulshetra',
  'Vivek Narayanpur',
];

/**
 * `photo` is a file in scripts/demo-photos, without its ending.
 * `daysAgo` is when it was posted. Gifts carry today's date.
 * `donations` are amounts in rupees, each from another person.
 * `collected` and `promised` are pledges, each from another person.
 * `joined` is how many people join.
 * `event` is when they come: `day` is 0 for Monday to 6 for Sunday, `inWeeks`
 * from this one, and it goes on for `weeks` when it is more than one day.
 *
 * Visitors of the live site can really give, and nobody collects or releases
 * what they pledge. So every open campaign needs far more than a few of them
 * give: at least 100 of each item, ₹1,00,000 or 30 people are left. And events
 * are two to six months ahead and end weeks apart, so that the site doesn't
 * look empty soon.
 */
exports.CAMPAIGNS = [
  // Just started
  {
    photo: 'mobile-clinic',
    title: 'A mobile clinic for riverside villages',
    description:
      'The villages along the river have no doctor of their own, and the nearest hospital is a long bus ride away. We want to fit out a used van as a small clinic that visits each village once a week. The money pays for the van, an examination table and the first months of medicine. Two retired nurses have already offered to travel with it.',
    type: 'fundraising',
    category: 'medical',
    tags: ['health', 'villages'],
    city: 'Lucknow, Uttar Pradesh',
    coordinates: [80.9462, 26.8467],
    organiser: 'Nandita Vaidyakar',
    daysAgo: 2,
    amountNeeded: 450000,
    donations: [5000, 2000, 500, 10000, 1000, 2500, 7500],
  },
  {
    photo: 'weekend-tutors',
    title: 'Weekend tutors for school children',
    description:
      'Many children in our neighbourhood have nobody at home who can help with maths and English. We are looking for people who can sit with a small group for two hours on Saturday or Sunday morning. You need patience, not a teaching degree. Notebooks, tea and a quiet room are already there.',
    type: 'participation',
    category: 'education',
    tags: ['children', 'teaching'],
    city: 'Kolkata, West Bengal',
    coordinates: [88.3639, 22.5726],
    organiser: 'Farhan Mistriwal',
    daysAgo: 3,
    participantGoal: 60,
    event: { inWeeks: 13, day: 5, from: '09:00', to: '11:00', weeks: 12 },
    joined: 3,
  },
  {
    photo: 'bicycle-repair',
    title: 'Repair day for old bicycles',
    description:
      'Every housing block has a few bicycles that only need a new tube and an hour of work. On our repair day we fix some three hundred of them together and pass them on to students who walk a long way to college. We need spare parts and people who like working with their hands. Anyone who has never changed a tyre can learn it on the spot.',
    type: 'community-drive',
    category: 'other',
    tags: ['repair', 'volunteers'],
    city: 'Ahmedabad, Gujarat',
    coordinates: [72.5714, 23.0225],
    organiser: 'Devika Thakoria',
    daysAgo: 1,
    items: [
      { name: 'Inner tubes', needed: 300, unit: 'pieces' },
      { name: 'Brake pads', needed: 250, unit: 'pairs' },
      { name: 'Bicycle lights', needed: 200, unit: 'pieces' },
    ],
    participantGoal: 50,
    event: { inWeeks: 17, day: 5, from: '10:00', to: '16:00' },
    collected: [
      { 'Inner tubes': 30, 'Brake pads': 16 },
      { 'Bicycle lights': 14 },
    ],
    promised: [{ 'Bicycle lights': 12 }],
    joined: 6,
  },

  // About half way
  {
    photo: 'sewing-workshop',
    title: "Sewing machines for a women's workshop",
    description:
      'A group of women meets every afternoon to sew school uniforms and cloth bags. They share three old machines, so most of them wait for their turn. With more machines they could take the orders they turn down today. The money also pays for a repair course, so that a broken machine is no longer the end of a working day.',
    type: 'fundraising',
    category: 'women-empowerment',
    tags: ['sewing', 'skills', 'work'],
    city: 'Jaipur, Rajasthan',
    coordinates: [75.7873, 26.9124],
    organiser: 'Leela Karunam',
    daysAgo: 19,
    amountNeeded: 300000,
    donations: [
      25000, 10000, 2500, 15000, 1000, 30000, 500, 12500, 20000, 5000, 7500,
      16000,
    ],
  },
  {
    photo: 'winter-blankets',
    title: 'Winter blankets for night shelters',
    description:
      'The nights are getting cold, and the shelters in our part of the city are full. Many people arrive with only what they wear. We collect warm things that are clean and in good condition, new or used. Our volunteers pick them up at your door and bring them to the shelters the same evening.',
    type: 'goods-donation',
    category: 'social',
    tags: ['blankets', 'winter'],
    city: 'New Delhi, Delhi',
    coordinates: [77.209, 28.6139],
    organiser: 'Harpreet Sahiwal',
    daysAgo: 9,
    items: [
      { name: 'Blankets', needed: 400, unit: 'pieces' },
      { name: 'Woollen caps', needed: 300, unit: 'pieces' },
      { name: 'Socks', needed: 300, unit: 'pairs' },
      { name: 'Floor mats', needed: 180, unit: 'pieces' },
    ],
    collected: [
      { Blankets: 40, 'Woollen caps': 30 },
      { Blankets: 25, Socks: 40 },
      { Blankets: 15, 'Floor mats': 20 },
      { 'Woollen caps': 25, Socks: 30 },
      { Blankets: 20, 'Floor mats': 12 },
    ],
    promised: [{ Blankets: 30 }, { 'Woollen caps': 20, Socks: 15 }],
  },
  {
    photo: 'reading-corner',
    title: 'A reading corner for the neighbourhood',
    description:
      'The old ticket room next to the market has been empty for years, and we may use it for free. We want to turn it into a place where children and grandparents can read together. The money pays for paint, lamps and a new floor. We also need books in Malayalam, Hindi and English, cushions to sit on, and people who open the room in the afternoon.',
    type: 'community-drive',
    category: 'community-development',
    tags: ['books', 'children', 'volunteers'],
    city: 'Kochi, Kerala',
    coordinates: [76.2673, 9.9312],
    organiser: 'Leela Karunam',
    daysAgo: 27,
    amountNeeded: 220000,
    items: [
      { name: 'Story books', needed: 600, unit: 'pieces' },
      { name: 'Floor cushions', needed: 150, unit: 'pieces' },
    ],
    participantGoal: 45,
    event: { inWeeks: 11, day: 0, from: '15:00', to: '18:00', weeks: 10 },
    donations: [20000, 7500, 30000, 2500, 25000, 15000],
    collected: [
      { 'Story books': 140 },
      { 'Story books': 95, 'Floor cushions': 24 },
    ],
    promised: [{ 'Story books': 40 }],
    joined: 12,
  },

  // Well on the way
  {
    photo: 'animal-shelter',
    title: 'A new roof for the animal shelter',
    description:
      'The tin roof of our shelter leaks in every corner, and last year the dogs spent the monsoon in the feed store. A local builder has offered to replace it for the price of the material. The new roof also gives the cows a dry place to stand. Work can start as soon as the last part of the money is there.',
    type: 'fundraising',
    category: 'animal-welfare',
    tags: ['animals'],
    city: 'Pune, Maharashtra',
    coordinates: [73.8567, 18.5204],
    organiser: 'Tenzin Norlha',
    daysAgo: 41,
    amountNeeded: 600000,
    donations: [
      50000, 100000, 20000, 10000, 5000, 80000, 30000, 2000, 60000, 15000,
      40000, 10000, 24000, 4000, 16000,
    ],
  },
  {
    photo: 'lake-clean-up',
    title: 'Morning clean-up at the lake',
    description:
      'Plastic bottles and bags collect along the shore after every weekend. We meet early, before it gets hot, and clean the path and the banks together. Gloves, sacks and breakfast are provided. Please bring a hat and shoes that may get wet.',
    type: 'participation',
    category: 'environment',
    tags: ['lake', 'volunteers'],
    city: 'Bengaluru, Karnataka',
    coordinates: [77.5946, 12.9716],
    organiser: 'Devika Thakoria',
    daysAgo: 12,
    participantGoal: 60,
    event: { inWeeks: 9, day: 6, from: '06:30', to: '09:30' },
    joined: 23,
  },
  {
    photo: 'dry-rations',
    title: 'Dry rations after the storm',
    description:
      'The storm has passed, but many families near the coast still cannot cook the way they used to. We pack rice, lentils and oil into bags that last a family for two weeks. Closed packets are best, because they stay dry on the way. We collect them at your home and hand them out with the local school.',
    type: 'goods-donation',
    category: 'disaster-relief',
    tags: ['food', 'relief'],
    city: 'Visakhapatnam, Andhra Pradesh',
    coordinates: [83.2185, 17.6868],
    organiser: 'Farhan Mistriwal',
    daysAgo: 16,
    items: [
      { name: 'Rice', needed: 1000, unit: 'kg' },
      { name: 'Lentils', needed: 300, unit: 'kg' },
      { name: 'Cooking oil', needed: 250, unit: 'litres' },
    ],
    collected: [
      { Rice: 150 },
      { Rice: 100, Lentils: 50 },
      { Lentils: 60, 'Cooking oil': 40 },
      { Rice: 120, 'Cooking oil': 30 },
      { Rice: 90, Lentils: 25, 'Cooking oil': 20 },
    ],
    promised: [{ Rice: 20 }, { Lentils: 10 }],
  },

  // Goods in eight more cities, for "What can you give?"
  {
    photo: 'rice-and-lentils',
    title: 'Monthly kits for families without work',
    description:
      'When the building sites stop, many families in our lanes lose their income from one day to the next. Once a month we pack a kit with rice and lentils for each of them, and add clothes and blankets where they are needed. Closed packets and clean clothes help the most. We collect them at your door and hand them out on the first Sunday.',
    type: 'goods-donation',
    category: 'social',
    tags: ['food', 'families', 'clothes'],
    city: 'Mumbai, Maharashtra',
    coordinates: [72.8777, 19.076],
    organiser: 'Farhan Mistriwal',
    daysAgo: 6,
    items: [
      { name: 'Rice', needed: 1500, unit: 'kg' },
      { name: 'Lentils', needed: 600, unit: 'kg' },
      { name: 'Clothes', needed: 800, unit: 'pieces' },
      { name: 'Blankets', needed: 400, unit: 'pieces' },
    ],
    collected: [
      { Rice: 200, Lentils: 80 },
      { Clothes: 120, Blankets: 30 },
      { Rice: 150 },
    ],
    promised: [{ Blankets: 25 }],
  },
  {
    photo: 'school-bags',
    title: 'School bags for the new term',
    description:
      'Four government schools near us start the new term soon, and many children carry their books in a plastic bag. A strong bag and a few empty notebooks make the first day easier. Used bags are welcome when the zips still work. Story books go to the small library of each school, and clothes to the children who ask for them.',
    type: 'goods-donation',
    category: 'education',
    tags: ['school', 'children', 'books'],
    city: 'Yelahanka, Bengaluru, Karnataka',
    coordinates: [77.5963, 13.1007],
    organiser: 'Leela Karunam',
    daysAgo: 4,
    items: [
      { name: 'School bags', needed: 400, unit: 'pieces' },
      { name: 'Notebooks', needed: 2000, unit: 'pieces' },
      { name: 'Story books', needed: 700, unit: 'pieces' },
      { name: 'Clothes', needed: 500, unit: 'pieces' },
    ],
    collected: [
      { Notebooks: 300, Clothes: 45 },
      { 'School bags': 35, 'Story books': 50 },
    ],
    promised: [{ 'Story books': 60 }],
  },
  {
    photo: 'shoes',
    title: 'Shoes and clothes for building workers',
    description:
      'The people who build the new flats often work in slippers, and their families live next to the site. We visit three sites every week and bring shoes, clothes and blankets in all sizes, also for children. Rice is for those who have just arrived and wait for their first pay. Please tie pairs of shoes together before we collect them.',
    type: 'goods-donation',
    category: 'community-development',
    tags: ['clothes', 'shoes', 'workers'],
    city: 'Hyderabad, Telangana',
    coordinates: [78.4867, 17.385],
    organiser: 'Harpreet Sahiwal',
    daysAgo: 14,
    items: [
      { name: 'Shoes', needed: 500, unit: 'pairs' },
      { name: 'Clothes', needed: 900, unit: 'pieces' },
      { name: 'Blankets', needed: 350, unit: 'pieces' },
      { name: 'Rice', needed: 800, unit: 'kg' },
    ],
    collected: [
      { Clothes: 210, Shoes: 60 },
      { Shoes: 85 },
      { Rice: 120 },
      { Clothes: 140, Blankets: 40 },
    ],
    promised: [{ Shoes: 20 }, { Rice: 50 }],
  },
  {
    photo: 'buckets',
    title: 'Household basics after the flood',
    description:
      'The water is gone, but what stood on the floor cannot be used any more. Families are cleaning their homes and start again with very little. We collect what everybody needs in the first weeks: dry bedsheets and blankets, buckets for clean water, and rice. Everything goes to the community hall and is given out street by street.',
    type: 'goods-donation',
    category: 'disaster-relief',
    tags: ['flood', 'relief', 'household'],
    city: 'Chennai, Tamil Nadu',
    coordinates: [80.2707, 13.0827],
    organiser: 'Nandita Vaidyakar',
    daysAgo: 8,
    items: [
      { name: 'Bedsheets', needed: 600, unit: 'pieces' },
      { name: 'Blankets', needed: 450, unit: 'pieces' },
      { name: 'Buckets', needed: 350, unit: 'pieces' },
      { name: 'Rice', needed: 1200, unit: 'kg' },
    ],
    collected: [
      { Rice: 250, Buckets: 40 },
      { Bedsheets: 110 },
      { Blankets: 70, Bedsheets: 60 },
      { Rice: 180 },
    ],
    promised: [{ Buckets: 30 }],
  },
  {
    photo: 'books-and-toys',
    title: "Books and toys for children's homes",
    description:
      "Five children's homes in the north of the city share one box of toys, which goes from house to house. We want each of them to have its own shelf with story books and games. Toys should be complete and easy to wash. Bags and clothes are for the older children, who change schools in spring and would like to start with something of their own.",
    type: 'goods-donation',
    category: 'child-welfare',
    tags: ['children', 'books', 'toys'],
    city: 'Salt Lake, Kolkata, West Bengal',
    coordinates: [88.4172, 22.5868],
    organiser: 'Devika Thakoria',
    daysAgo: 22,
    items: [
      { name: 'Story books', needed: 800, unit: 'pieces' },
      { name: 'Toys', needed: 500, unit: 'pieces' },
      { name: 'School bags', needed: 250, unit: 'pieces' },
      { name: 'Clothes', needed: 600, unit: 'pieces' },
    ],
    collected: [
      { 'Story books': 180, Toys: 45 },
      { Toys: 90 },
      { Clothes: 130 },
      { 'Story books': 75, 'School bags': 30 },
    ],
    promised: [{ Toys: 25 }, { 'Story books': 40 }],
  },
  {
    photo: 'notebooks',
    title: 'Notebooks and laptops for village schools',
    description:
      'Twelve village schools west of the city have teachers and electricity, but hardly anything to write in and not one computer. We collect empty notebooks, books and bags, and laptops that still start. Two of our volunteers delete everything on them and install free learning programs. Please add the charger if you still have it.',
    type: 'goods-donation',
    category: 'education',
    tags: ['school', 'villages', 'computers'],
    city: 'Kothrud, Pune, Maharashtra',
    coordinates: [73.8077, 18.5074],
    organiser: 'Tenzin Norlha',
    daysAgo: 17,
    items: [
      { name: 'School bags', needed: 300, unit: 'pieces' },
      { name: 'Notebooks', needed: 2500, unit: 'pieces' },
      { name: 'Books', needed: 800, unit: 'pieces' },
      { name: 'Laptops', needed: 120, unit: 'pieces' },
    ],
    collected: [
      { Notebooks: 500 },
      { Laptops: 6, Books: 90 },
      { Notebooks: 350, 'School bags': 40 },
    ],
    promised: [{ Laptops: 3 }, { Books: 50 }],
  },
  {
    photo: 'sweaters',
    title: 'Sweaters for cold mornings',
    description:
      'Rickshaw drivers and market women start long before the sun is up, and the fog makes the mornings feel colder than they are. At four places in the city we hand out sweaters, blankets and closed shoes, together with a cup of tea. The rice goes to the kitchen that cooks for them. Wool that is clean and has no holes is best.',
    type: 'goods-donation',
    category: 'social',
    tags: ['winter', 'clothes', 'blankets'],
    city: 'Gomti Nagar, Lucknow, Uttar Pradesh',
    coordinates: [81.0037, 26.85],
    organiser: 'Farhan Mistriwal',
    daysAgo: 11,
    items: [
      { name: 'Blankets', needed: 500, unit: 'pieces' },
      { name: 'Sweaters', needed: 700, unit: 'pieces' },
      { name: 'Shoes', needed: 400, unit: 'pairs' },
      { name: 'Rice', needed: 900, unit: 'kg' },
    ],
    collected: [
      { Sweaters: 160 },
      { Blankets: 85, Sweaters: 90 },
      { Shoes: 55 },
      { Rice: 200 },
    ],
    promised: [{ Blankets: 30 }],
  },
  {
    photo: 'clothes-boxes',
    title: 'An open cupboard for everybody',
    description:
      'In a small room behind the library there is a cupboard without a lock. Whoever has too much puts something in, and whoever needs something takes it, without a form and without a question. It is empty every evening, so we are looking for more: rice, clothes for all ages, books and blankets. Please wash clothes before you bring them.',
    type: 'goods-donation',
    category: 'community-development',
    tags: ['sharing', 'clothes', 'food'],
    city: 'Nagpur, Maharashtra',
    coordinates: [79.0882, 21.1458],
    organiser: 'Nandita Vaidyakar',
    daysAgo: 5,
    items: [
      { name: 'Rice', needed: 1000, unit: 'kg' },
      { name: 'Clothes', needed: 900, unit: 'pieces' },
      { name: 'Books', needed: 700, unit: 'pieces' },
      { name: 'Blankets', needed: 350, unit: 'pieces' },
    ],
    collected: [
      { Clothes: 150, Books: 60 },
      { Rice: 180, Blankets: 25 },
      { Books: 110 },
    ],
    promised: [{ Blankets: 20 }, { Rice: 40 }],
  },

  // Closed, because everything has arrived
  {
    photo: 'raincoats',
    title: 'Raincoats for the walk to school',
    description:
      'During the monsoon many children in our area stay at home, because they would arrive at school wet and cold. A raincoat is a small thing that keeps them in class. We collect sizes for children from six to fourteen. The school hands them out quietly, so that nobody has to ask.',
    type: 'goods-donation',
    category: 'child-welfare',
    tags: ['children', 'monsoon'],
    city: 'Bhopal, Madhya Pradesh',
    coordinates: [77.4126, 23.2599],
    organiser: 'Nandita Vaidyakar',
    daysAgo: 124,
    items: [{ name: 'Raincoats', needed: 60, unit: 'pieces' }],
    collected: [
      { Raincoats: 20 },
      { Raincoats: 15 },
      { Raincoats: 10 },
      { Raincoats: 15 },
    ],
  },
];
