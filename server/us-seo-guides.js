// Public guide pages for search: the 2027 Fire Goat year by zodiac animal, and the ten Day Masters.
// Plain editorial text, kept here so us-seo.js stays about page structure. Readings are framed as themes for
// reflection, never as predictions (see the disclaimer in us-seo.js).

export const YEAR = {
  year: 2027, cn: '丁未', label: 'Fire Goat', stem: 'ding', branch: '未',
  lunarNewYear: 'February 6, 2027', liChun: 'February 4, 2027', ends: 'January 25, 2028',
};

// Order follows the twelve branches. `years` are birth years by the Lunar New Year rule (people born in January or early
// February belong to the previous animal); pages only list the years up to 2026.
export const ANIMALS = [
  {
    key: 'rat', name: 'Rat', branch: '子', years: [1948, 1960, 1972, 1984, 1996, 2008, 2020], relation: 'Harm (子未相害)',
    tone: 'quiet friction',
    summary: 'Rat and Goat form a "harm" pair in the traditional branch rules, so 2027 is read as a year of small misunderstandings rather than big upheaval.',
    body: [
      'In the old branch charts the Rat (子) and the Goat (未) are a harm pair. It is the mildest of the difficult relationships. Nothing dramatic is meant by it, more a feeling that people are slightly out of step with you, or that a promise said out loud didn\'t land the way you meant it.',
      'The practical reading is to over-communicate a little. Confirm plans in writing, say the obvious thing, check in with people you assume are fine. Rats are usually quick, and the risk this year is moving faster than the people around you can follow.',
      'The Fire stem of the year sits well against the Rat\'s Water if you treat it as warmth instead of pressure: projects that need persistence and a bit of patience with others tend to be the ones worth picking.',
    ],
    try: 'Pick one relationship that has gone a bit quiet and reach out first.',
  },
  {
    key: 'ox', name: 'Ox', branch: '丑', years: [1949, 1961, 1973, 1985, 1997, 2009, 2021], relation: 'Clash (丑未相冲)',
    tone: 'change and movement',
    summary: 'Ox sits directly opposite Goat on the zodiac wheel, the traditional "clash" with the year, so 2027 is a year of movement for Ox people.',
    body: [
      'The Ox (丑) and the Goat (未) are opposite each other, which makes 2027 a clash year for the Ox. In folk practice this is the year people wear red or are told to be careful. A more useful way to read it: things that have been stuck tend to get moved, whether you push them or not.',
      'Clash years often bring a move, a job change, a shift in a long relationship, or a change of routine you didn\'t choose. Oxen like steady ground, so the advice is mostly about pacing. Make the big decisions slowly, keep one or two habits fixed while the rest moves, and don\'t sign things in a rush.',
      'Both Ox and Goat are Earth branches, so the clash is earth against earth: a shake-up of foundations, not a loss of them. Plenty of people look back on a clash year as the one where they finally changed something they had wanted to change.',
    ],
    try: 'Write down the one thing you would actually like to be different by the end of 2027.',
  },
  {
    key: 'tiger', name: 'Tiger', branch: '寅', years: [1950, 1962, 1974, 1986, 1998, 2010, 2022], relation: 'No direct tie',
    tone: 'feeding the fire',
    summary: 'Tiger has no direct tie to the Goat, but Tiger is Wood and 2027 is a Fire year, so Tigers tend to be the ones giving energy to others.',
    body: [
      'The Tiger (寅) has no formal combination or clash with the Goat (未), which is usually read as a fairly open year. The more interesting part is the elements. The Tiger carries Wood, and the year\'s stem is Fire. Wood feeds Fire.',
      'In plain terms, Tigers in 2027 are likely to be the ones fuelling other people\'s plans, starting things, encouraging, lending energy. That can feel great, and it can also wear you down if you never get anything back.',
      'It\'s a good year to start projects that need a spark and a lot of initial push. Just be choosy about whose fire you are feeding.',
    ],
    try: 'Notice which people leave you with more energy than they take, and spend more time with them.',
  },
  {
    key: 'rabbit', name: 'Rabbit', branch: '卯', years: [1951, 1963, 1975, 1987, 1999, 2011, 2023], relation: 'Trine (亥卯未三合)',
    tone: 'allies',
    summary: 'Rabbit, Goat and Pig form one of the four zodiac trines, so the Rabbit is one of the Goat\'s natural allies in 2027.',
    body: [
      'Pig (亥), Rabbit (卯) and Goat (未) make up the Wood trine, one of the four friendly triangles in the Chinese zodiac. A trine with the year animal is one of the better positions to be in.',
      'Rabbits are usually tactful and good at reading a room. In 2027 that shows up as being easy to work with. Introductions, collaborations, joining a team or a community, these come more naturally than usual.',
      'The year\'s Fire draws on the Rabbit\'s Wood, so creative work and anything you make with your hands has a good backdrop. The thing to watch is saying yes to everyone because it\'s easy.',
    ],
    try: 'Say yes to one collaboration you would normally talk yourself out of.',
  },
  {
    key: 'dragon', name: 'Dragon', branch: '辰', years: [1952, 1964, 1976, 1988, 2000, 2012, 2024], relation: 'No direct tie',
    tone: 'steady ground',
    summary: 'Dragon has no direct tie to the Goat. Both are Earth branches, and the Fire year adds warmth to the Dragon\'s Earth.',
    body: [
      'The Dragon (辰) has no formal combination or clash with the Goat (未), so 2027 is read as a neutral, open year. Both are Earth branches, and in the five-element cycle Fire produces Earth, so the year\'s stem is supportive in the background.',
      'Dragons tend to think big. A neutral year is a good one for the unglamorous parts of big plans: savings, skills, the structure behind something you want to build in 2028 and after.',
      'There\'s not much external pressure in the chart, which means the momentum has to come from you.',
    ],
    try: 'Pick a skill you want to be good at by 2028 and give it a fixed weekly hour.',
  },
  {
    key: 'snake', name: 'Snake', branch: '巳', years: [1953, 1965, 1977, 1989, 2001, 2013, 2025], relation: 'Seasonal group (巳午未三会)',
    tone: 'fire season',
    summary: 'Snake, Horse and Goat are the three branches of summer, the Fire direction, so 2027 is a familiar, high-energy year for the Snake.',
    body: [
      'Snake (巳), Horse (午) and Goat (未) are the three summer branches. Together they make the southern, Fire direction. 2027 has a Fire stem on top of the Goat, so for a Snake this is a year of familiar weather.',
      'Snakes are usually thoughtful and private. A Fire year pulls things outward: more visibility, more people noticing your work, more invitations. It can be a good year to show something you have been quietly working on.',
      'Too much of the same element is the usual caution. Keep some cool, quiet time in the week, and don\'t let a busy year push out rest.',
    ],
    try: 'Share one thing you made this year that you have been keeping to yourself.',
  },
  {
    key: 'horse', name: 'Horse', branch: '午', years: [1954, 1966, 1978, 1990, 2002, 2014, 2026], relation: 'Six harmony (午未相合)',
    tone: 'best match',
    summary: 'Horse and Goat are a "six harmony" pair, the closest match the zodiac has, so 2027 is traditionally one of the Horse\'s easier years.',
    body: [
      'Horse (午) and Goat (未) form one of the six harmony pairs, the zodiac\'s closest one-to-one match. Coming straight after the Horse\'s own year in 2026, 2027 is usually read as a relief.',
      'Harmony years are good for partnerships of any kind: a relationship, a business partner, a close friend you build something with. Things that felt like hard work last year tend to come together a little more easily.',
      'The only real caution is complacency. A comfortable year is a great time to put down roots, and an easy one to waste.',
    ],
    try: 'Make one plan with the person you work best with.',
  },
  {
    key: 'goat', name: 'Goat', branch: '未', years: [1955, 1967, 1979, 1991, 2003, 2015, 2027], relation: 'Own year (本命年)',
    tone: 'your own year',
    summary: '2027 is the Goat\'s own year (本命年). Folk tradition treats your own year with care, often with a little red for luck.',
    body: [
      'Your own zodiac year, the 本命年, comes around every twelve years. Folk custom says it\'s a year to be a bit careful, which is why people get red socks, red string bracelets or red underwear as gifts around Lunar New Year.',
      'A gentler reading: your own year turns the attention back to you. It\'s a good time to look at where you are compared to twelve years ago, and what you want the next twelve to look like.',
      'Goats are known for being kind, creative and a little sensitive. In a year that is full of your own energy, the useful habit is to look after yourself first instead of absorbing everyone else\'s mood.',
    ],
    try: 'Write a letter to yourself to open in 2039, the next Goat year.',
  },
  {
    key: 'monkey', name: 'Monkey', branch: '申', years: [1956, 1968, 1980, 1992, 2004, 2016, 2028], relation: 'No direct tie',
    tone: 'supported',
    summary: 'Monkey has no direct tie to the Goat. The Goat\'s Earth produces the Monkey\'s Metal, so the year is read as quietly supportive.',
    body: [
      'The Monkey (申) has no formal combination or clash with the Goat (未). Element-wise the Goat is Earth and the Monkey is Metal, and Earth produces Metal, so the year\'s branch is mildly on your side.',
      'The year\'s Fire stem works on Metal the way heat works on metal: it shapes it. Expect some pressure that makes you better at something. Deadlines, a demanding project, a teacher who is hard on you.',
      'Monkeys are clever and like variety. This year rewards picking a few things and finishing them over starting many.',
    ],
    try: 'Finish one half-done thing before starting anything new.',
  },
  {
    key: 'rooster', name: 'Rooster', branch: '酉', years: [1957, 1969, 1981, 1993, 2005, 2017, 2029], relation: 'No direct tie',
    tone: 'refining',
    summary: 'Rooster has no direct tie to the Goat. Earth supports the Rooster\'s Metal while the Fire stem adds a refining pressure.',
    body: [
      'The Rooster (酉) has no formal relationship with the Goat (未). Like the Monkey, it\'s a Metal branch that the Goat\'s Earth supports, so 2027 is read as a steady background year.',
      'Roosters are precise and like doing things properly. A Fire year turns up the heat on Metal, which in practice tends to mean higher standards from outside: reviews, audits, people expecting more.',
      'If you already like getting the details right, this is your kind of year. Just leave some room for things to be good enough.',
    ],
    try: 'Choose the one detail that matters most this month and let the rest go.',
  },
  {
    key: 'dog', name: 'Dog', branch: '戌', years: [1958, 1970, 1982, 1994, 2006, 2018, 2030], relation: 'Punishment (丑戌未三刑)',
    tone: 'rules and friction',
    summary: 'Dog and Goat are linked by the traditional "punishment" pattern, so 2027 is read as a year of rules, paperwork and friction for Dogs.',
    body: [
      'Ox (丑), Dog (戌) and Goat (未) form one of the "three punishments" in the old branch rules, and Dog and Goat are also a "destruction" pair. It sounds worse than it is. In practice it is read as friction with rules and with people close to you.',
      'Think contracts, paperwork, bureaucracy, or a disagreement with family about how something should be done. Dogs are loyal and have a strong sense of fairness, so the friction tends to come from things feeling unfair.',
      'The useful approach is to be careful and boring where it counts: read what you sign, keep records, and pick your battles.',
    ],
    try: 'Sort out one piece of admin you have been putting off.',
  },
  {
    key: 'pig', name: 'Pig', branch: '亥', years: [1959, 1971, 1983, 1995, 2007, 2019, 2031], relation: 'Trine (亥卯未三合)',
    tone: 'allies',
    summary: 'Pig, Rabbit and Goat form the Wood trine, so the Pig is one of the Goat\'s natural allies in 2027.',
    body: [
      'Pig (亥), Rabbit (卯) and Goat (未) are the three branches of the Wood trine, so 2027 puts the Pig in a friendly position with the year.',
      'Pigs are generous and easy-going, and a trine year tends to bring good company: people who want to help, groups that welcome you, friends who show up. It\'s a good year for anything social.',
      'The Pig\'s Water and the year\'s Fire balance each other. You may notice yourself being the calm one in heated situations, which is a useful role to play.',
    ],
    try: 'Host something small: a dinner, a walk, a group chat that actually meets.',
  },
];

// The year's stem (丁, Yin Fire) seen from each Day Master: the ten-god relationship, in content.tenGods' friendly names.
// `with` is a short reading for 2027; `about` describes the Day Master itself.
export const DAY_MASTERS = {
  jia: {
    tenGod: '伤官',
    about: 'Jia is Yang Wood, pictured as a tall tree. Jia people tend to be upright and self-directed, they like to grow in one clear direction and they usually find it hard to bend. When things go well they are the steady, principled one in a group. Under pressure they can get stubborn.',
    with: 'The Ding Fire of 2027 is what Jia Wood produces, the "Expression" star. Expect more of an urge to speak up, create and push back. It\'s a strong year for writing, teaching and making things, and a year to be a little careful about saying the blunt version out loud.',
  },
  yi: {
    tenGod: '食神',
    about: 'Yi is Yin Wood, pictured as a vine or a flowering plant. Yi people are adaptable and graceful, they find a way around obstacles rather than through them, and they are often good with people. They can be underestimated, which they sometimes use to their advantage.',
    with: 'Ding Fire is the "Ease" star for Yi Wood, the most relaxed of the output stars. 2027 is a good year for enjoyment, creativity and doing things for their own sake. Good food, hobbies and a slower pace come easily. The thing to watch is drifting.',
  },
  bing: {
    tenGod: '劫财',
    about: 'Bing is Yang Fire, pictured as the sun. Bing people are warm, generous and hard to ignore. They light up a room and tend to give a lot. The flip side is a short attention span and a habit of burning out after the big start.',
    with: 'Ding Fire is a peer for Bing, the "Competition" star. 2027 brings more people around you with similar energy: rivals, collaborators, friends who want the same thing. Teamwork can be great. Watch money lent or shared, and don\'t take every comparison personally.',
  },
  ding: {
    tenGod: '比肩',
    about: 'Ding is Yin Fire, pictured as candlelight. Ding people are attentive and intuitive, they notice small things and give steady, focused care. They often light the way for others without being in the spotlight themselves.',
    with: 'The year stem is Ding itself, the "Allies" star. A year that feels like you: more confidence, more people on your wavelength, more clarity about what you want. Partnerships between equals do well. The caution is going it alone because you feel strong.',
  },
  wu: {
    tenGod: '正印',
    about: 'Wu is Yang Earth, pictured as a mountain. Wu people are steady, dependable and big-hearted, the person others lean on. They change slowly and they are hard to move once decided.',
    with: 'Ding Fire produces Earth, so for Wu it is the "Support" star. 2027 is a good year for learning, mentors, qualifications and being looked after for once. Help comes more easily than usual. Let it.',
  },
  ji: {
    tenGod: '偏印',
    about: 'Ji is Yin Earth, pictured as a garden or a field. Ji people are nurturing, practical and patient. They are good at making things grow over time and they tend to see what other people need before they do.',
    with: 'Ding Fire is the "Insight" star for Ji Earth, an unconventional kind of support. 2027 favours study that is a bit unusual, intuition, spiritual interests and time alone to think. It can also feel a bit lonely. Keep a few close people close.',
  },
  geng: {
    tenGod: '正官',
    about: 'Geng is Yang Metal, pictured as raw steel or an axe. Geng people are decisive, principled and brave. They like clear rules and a fair fight, and they get things done.',
    with: 'Fire shapes Metal, and Ding is the "Structure" star for Geng. 2027 tends to bring responsibility: a title, a role, a commitment, or rules you have to work within. It\'s a good year for career steps and for being recognised. Keep some room for yourself inside the structure.',
  },
  xin: {
    tenGod: '七杀',
    about: 'Xin is Yin Metal, pictured as a jewel. Xin people are refined, discerning and quietly proud. They care about quality and they notice when something is a bit off.',
    with: 'Ding Fire is the "Pressure" star for Xin Metal, the more intense form of structure. 2027 can feel demanding: tough deadlines, strong personalities, high stakes. Handled well, pressure is what makes the jewel. Choose your challenges instead of taking all of them.',
  },
  ren: {
    tenGod: '正财',
    about: 'Ren is Yang Water, pictured as a river or the open sea. Ren people are curious, free-moving and big-picture thinkers. They are good at adapting and they can be hard to pin down.',
    with: 'Ding Fire is the "Earnings" star for Ren Water, and Ren and Ding also form a combination (丁壬合). 2027 is read as a steady year for income, practical results and commitments, including relationships. A good year to build something that pays.',
  },
  gui: {
    tenGod: '偏财',
    about: 'Gui is Yin Water, pictured as rain or morning dew. Gui people are gentle, perceptive and imaginative. They work quietly and tend to understand people better than they let on.',
    with: 'Ding Fire is the "Opportunity" star for Gui Water. 2027 brings chances that come sideways: side projects, a lucky introduction, money from somewhere unexpected. Good for trying things. Keep track of what you commit to.',
  },
};
