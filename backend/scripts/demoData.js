/**
 * The made-up people and campaigns of scripts/demoCampaigns.js. Nobody here is
 * real, and neither is any of these appeals.
 *
 * It only says who gives what. All totals follow from that, because the script
 * lets everybody donate, pledge and join the way the website does.
 */

// example.com belongs to nobody, so no email can ever arrive there. Accounts
// with this ending are what the script recognises its own campaigns by.
exports.EMAIL_END = '@demo.example.com';

// Of every demo account, to look around as one of them on your own computer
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
    participantGoal: 18,
    event: { inWeeks: 1, day: 5, from: '09:00', to: '11:00', weeks: 12 },
    joined: 3,
  },
  {
    photo: 'bicycle-repair',
    title: 'Repair day for old bicycles',
    description:
      'Every housing block has a few bicycles that only need a new tube and an hour of work. On our repair day we fix them together and pass them on to students who walk a long way to college. We need spare parts and people who like working with their hands. Anyone who has never changed a tyre can learn it on the spot.',
    type: 'community-drive',
    category: 'other',
    tags: ['repair', 'volunteers'],
    city: 'Ahmedabad, Gujarat',
    coordinates: [72.5714, 23.0225],
    organiser: 'Devika Thakoria',
    daysAgo: 1,
    items: [
      { name: 'Inner tubes', needed: 50, unit: 'pieces' },
      { name: 'Brake pads', needed: 40, unit: 'pairs' },
      { name: 'Tool kits', needed: 6, unit: 'sets' },
    ],
    participantGoal: 12,
    event: { inWeeks: 2, day: 5, from: '10:00', to: '16:00' },
    collected: [{ 'Inner tubes': 6 }],
    promised: [{ 'Tool kits': 1 }],
    joined: 2,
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
    amountNeeded: 180000,
    donations: [
      15000, 5000, 2500, 10000, 1000, 20000, 500, 7500, 12000, 3000, 5000,
      11500,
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
      { name: 'Blankets', needed: 200, unit: 'pieces' },
      { name: 'Woollen caps', needed: 150, unit: 'pieces' },
      { name: 'Socks', needed: 150, unit: 'pairs' },
      { name: 'Floor mats', needed: 60, unit: 'pieces' },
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
      'The old ticket room next to the market has been empty for years, and we may use it for free. We want to turn it into a place where children and grandparents can read together. The money pays for paint, lamps and a new floor. We also need books in Malayalam, Hindi and English, and people who open the room in the afternoon.',
    type: 'community-drive',
    category: 'community-development',
    tags: ['books', 'children', 'volunteers'],
    city: 'Kochi, Kerala',
    coordinates: [76.2673, 9.9312],
    organiser: 'Leela Karunam',
    daysAgo: 27,
    amountNeeded: 60000,
    items: [
      { name: 'Story books', needed: 120, unit: 'pieces' },
      { name: 'Bookshelves', needed: 4, unit: 'pieces' },
    ],
    participantGoal: 15,
    event: { inWeeks: 3, day: 0, from: '15:00', to: '18:00', weeks: 10 },
    donations: [5000, 2500, 10000, 1000, 7500, 4000],
    collected: [{ 'Story books': 40 }, { 'Story books': 25, Bookshelves: 2 }],
    promised: [{ 'Story books': 20 }],
    joined: 8,
  },

  // Nearly complete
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
    amountNeeded: 250000,
    donations: [
      25000, 50000, 10000, 5000, 2500, 40000, 15000, 1000, 30000, 7500, 20000,
      5000, 12000, 2000, 8000,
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
    participantGoal: 25,
    event: { inWeeks: 1, day: 6, from: '06:30', to: '09:30' },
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
      { name: 'Rice', needed: 500, unit: 'kg' },
      { name: 'Lentils', needed: 150, unit: 'kg' },
      { name: 'Cooking oil', needed: 100, unit: 'litres' },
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
