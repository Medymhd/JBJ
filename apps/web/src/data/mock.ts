export const currentMember = {
  name: 'Fatima A. Baloch',
  initials: 'FA',
  branch: 'Mombasa',
  household: 'Jamnagar House',
  role: 'Member',
  committeeRole: 'Youth programme'
};

export type ProjectStatus = 'fundraising' | 'in_progress' | 'upcoming' | 'proposed' | 'completed';

export interface Project {
  id: string;
  title: string;
  category: string;
  status: ProjectStatus;
  statusLabel: string;
  description: string;
  purpose: string;
  objectives: string[];
  raised: number;
  target: number;
  budget: number;
  contributors: number;
  image: string;
  startLabel: string;
  endLabel: string;
  budgetItems: { label: string; amount: number }[];
  updates: { kind: string; date: string; title: string; body: string }[];
}

const gbp = (n: number) =>
  '£' + n.toLocaleString('en-GB');

export { gbp };

export const projects: Project[] = [
  {
    id: 'prj-community',
    title: 'Family Community Development Centre',
    category: 'Community Development',
    status: 'fundraising',
    statusLabel: 'Fundraising',
    description:
      'A shared home for the Jammat in Mombasa: a hall for meetings and nikah ceremonies, a small library, and rooms for youth classes and family welfare visits.',
    purpose:
      'We currently borrow space for every gathering and store the family archives in three different houses. A permanent centre gives the Jammat a place of its own and a base for the welfare work across the coast.',
    objectives: [
      'Build and furnish a 120-seat multipurpose hall',
      'Create a small family library and archive room',
      'Provide two rooms for youth and education programmes',
      'Make the ground floor accessible for elders'
    ],
    raised: 6500,
    target: 10000,
    budget: 14000,
    contributors: 8,
    image: '/images/project-community.jpg',
    startLabel: '3 Oct 2025',
    endLabel: '30 Jul 2026',
    budgetItems: [
      { label: 'Survey, drawings and approvals', amount: 1500 },
      { label: 'Coral stone and blockwork', amount: 4800 },
      { label: 'Roof, joinery and glazing', amount: 3800 },
      { label: 'Electrical, water and sanitation', amount: 2400 },
      { label: 'Furniture and archive cabinets', amount: 1500 }
    ],
    updates: [
      {
        kind: 'Progress',
        date: '18 Nov 2026',
        title: 'Foundations complete and stone delivered',
        body: 'The foundation strip is finished and the first delivery of coral stone is on site. The committee has approved the revised roof quotation, which came in £600 under budget.'
      },
      {
        kind: 'Financial update',
        date: '27 Oct 2026',
        title: 'Financial update — phase one',
        body: 'Phase one payments for survey, stone and labour have been settled in full. A full statement is available to the treasurer and can be requested by any member through the committee.'
      }
    ]
  },
  {
    id: 'prj-water',
    title: 'Clean Water for Mtwapa Households',
    category: 'Water & Welfare',
    status: 'in_progress',
    statusLabel: 'In progress',
    description:
      'A borehole and solar pump serving eleven Jamnagar households and their neighbours in Mtwapa, ending the daily walk for water during the dry season.',
    purpose:
      'Mtwapa households currently walk daily for water in the dry season. A solar borehole at the first point ends that walk for eleven households and their neighbours.',
    objectives: [
      'Drill and commission the borehole and solar pump',
      'Build the first water point and storage tank',
      'Complete the second water point for neighbouring households'
    ],
    raised: 3120,
    target: 4000,
    budget: 5200,
    contributors: 8,
    image: '/images/project-water.jpg',
    startLabel: '12 Sep 2025',
    endLabel: '28 Feb 2026',
    budgetItems: [
      { label: 'Survey and drilling', amount: 2100 },
      { label: 'Solar pump and panels', amount: 1700 },
      { label: 'Tank, piping and water points', amount: 1400 }
    ],
    updates: [
      {
        kind: 'Progress',
        date: '24 Nov 2026',
        title: 'Water flowing at the first point',
        body: 'The pump was commissioned this week and the first water point is in use. A further £880 completes the second point and the storage tank.'
      }
    ]
  },
  {
    id: 'prj-education',
    title: 'Madrasa Classrooms and School Kit Fund',
    category: 'Education',
    status: 'in_progress',
    statusLabel: 'In progress',
    description:
      'Two new classrooms for the coastal madrasa and a termly kit of books and uniforms for every Jamnagar child who needs one.',
    purpose:
      'Classrooms are full and families carry the cost of kits alone each term. This fund builds the rooms and keeps every Jamnagar child equipped.',
    objectives: [
      'Build two classrooms at the coastal madrasa',
      'Fund termly books, uniforms and exam materials'
    ],
    raised: 2150,
    target: 6000,
    budget: 7200,
    contributors: 8,
    image: '/images/project-education.jpg',
    startLabel: '5 Nov 2025',
    endLabel: '30 Jun 2026',
    budgetItems: [
      { label: 'Classroom construction', amount: 5200 },
      { label: 'Termly school kits', amount: 2000 }
    ],
    updates: [
      {
        kind: 'Progress',
        date: '21 Nov 2026',
        title: 'Termly kits distributed',
        body: 'Kits for the new term were handed out at the madrasa on Saturday. Thirty-one children were equipped this term.'
      }
    ]
  },
  {
    id: 'prj-health',
    title: 'Coastal Family Health Clinic',
    category: 'Health',
    status: 'proposed',
    statusLabel: 'Proposed',
    description:
      'A proposal for a small clinic offering maternal health checks, vaccinations and a monthly doctor’s visit for the Jammat and neighbouring families.',
    purpose:
      'A small clinic room within the community centre would offer maternal checks, vaccinations and a monthly doctor’s visit for Jamnat families and neighbours.',
    objectives: [
      'Agree the clinic room within the community centre',
      'Staff a monthly doctor and nurse visit',
      'Open maternal checks and vaccinations to the neighbourhood'
    ],
    raised: 0,
    target: 12000,
    budget: 16000,
    contributors: 0,
    image: '/images/project-water.jpg',
    startLabel: '—',
    endLabel: 'To be agreed',
    budgetItems: [
      { label: 'Clinic room fit-out', amount: 9000 },
      { label: 'First-year staffing', amount: 7000 }
    ],
    updates: [
      {
        kind: 'Consultation',
        date: '21 Nov 2026',
        title: 'Consultation opens with members',
        body: 'The committee is consulting members on the clinic proposal before committing funds. Share your views on the family poll.'
      }
    ]
  },
  {
    id: 'prj-masjid',
    title: 'Masjid Restoration — Jamnagar House',
    category: 'Mosque & Religious',
    status: 'completed',
    statusLabel: 'Completed',
    description:
      'Restoration of the family masjid: a new roof, restored coral walls, rewiring and a clean water supply for wudu.',
    purpose: 'The family masjid needed a roof, rewiring and a reliable water supply. The restoration is complete.',
    objectives: ['New roof and restored coral walls', 'Full rewiring', 'Clean water supply for wudu'],
    raised: 8000,
    target: 8000,
    budget: 8000,
    contributors: 8,
    image: '/images/heritage.jpg',
    startLabel: '15 Feb 2025',
    endLabel: '23 Oct 2025',
    budgetItems: [
      { label: 'Roof and coral walls', amount: 4600 },
      { label: 'Electrical and water', amount: 3400 }
    ],
    updates: [
      {
        kind: 'Completion',
        date: '23 Oct 2025',
        title: 'Masjid reopened',
        body: 'The restored masjid reopened with Friday prayer. JazakumAllahu Khairan to everyone who contributed.'
      }
    ]
  }
];

export const causes = [
  { id: 'cause-welfare', name: 'Family welfare', description: 'Direct support for Jamnagar families through illness, bereavement or hardship.', raised: 550, contributors: 3 },
  { id: 'cause-need', name: 'Families in need', description: 'Food parcels, school fees and emergency relief for families in our coastal community.', raised: 420, contributors: 3 },
  { id: 'cause-development', name: 'Community development', description: 'Building and maintaining shared spaces that bring the Jammat together.', raised: 280, contributors: 3 },
  { id: 'cause-emergency', name: 'Emergency assistance', description: 'A standing fund for floods, fires and urgent medical evacuations.', raised: 200, contributors: 3 },
  { id: 'cause-mosque', name: 'Mosque and religious initiatives', description: 'Upkeep of our mosque, Quran teaching and religious gatherings.', raised: 180, contributors: 3 },
  { id: 'cause-education', name: 'Education', description: 'Scholarships, madrasa supplies and school equipment for our children.', raised: 140, contributors: 3 },
  { id: 'cause-general', name: 'General charitable fund', description: 'Allocated by the treasurer where the need is greatest.', raised: 80, contributors: 3 }
];

export interface Member {
  id: string;
  name: string;
  initials: string;
  branch: string;
  location: string;
  role: string;
  bio: string;
  tone: string;
  verified?: boolean;
  shared: boolean;
}

export const members: Member[] = [
  { id: 'mem-ahmed', name: 'Ahmed Baloch', initials: 'AB', branch: 'Mombasa', location: 'Marine engineer', role: 'Member', bio: 'Helps with logistics for Jammat events and the coastal youth programme.', tone: 'bg-jbj-emerald text-jbj-ivory', verified: true, shared: true },
  { id: 'mem-salim', name: 'Salim Baloch', initials: 'SB', branch: 'Lamu', location: 'Dhow builder', role: 'Member', bio: 'Historian of the Jamnagar family line and keeper of the old photographs.', tone: 'bg-jbj-gold text-[#3a2613]', verified: true, shared: true },
  { id: 'mem-maryam', name: 'Maryam Baloch', initials: 'MB', branch: 'Malindi', location: 'Paediatric nurse', role: 'Committee', bio: 'Coordinates family welfare visits and the monthly health clinic.', tone: 'bg-jbj-terracotta text-white', verified: true, shared: true },
  { id: 'mem-zainab', name: 'Zainab Baloch', initials: 'ZB', branch: 'Nairobi', location: 'Architect', role: 'Member', bio: 'Advising on the community centre design and accessibility details.', tone: 'bg-jbj-forest text-jbj-ivory', shared: false },
  { id: 'mem-aisha', name: 'Aisha Khan', initials: 'AK', branch: 'Diaspora — UK', location: 'Pharmacist', role: 'Member', bio: 'Runs the UK fundraising circle and the annual school kit appeal.', tone: 'bg-jbj-bronze text-white', shared: false },
  { id: 'mem-hassan', name: 'Hassan Baloch', initials: 'HB', branch: 'Mtwapa', location: 'Teacher', role: 'Member', bio: 'Teacher at the coastal madrasa and mentor to the youth group.', tone: 'bg-jbj-deep text-jbj-ivory', shared: false },
  { id: 'mem-fatima', name: 'Fatima Baloch', initials: 'FB', branch: 'Jamnagar House', location: 'Retired teacher', role: 'Elder', bio: 'Keeper of our family recipes and the annual Eid menu.', tone: 'bg-jbj-emerald text-jbj-ivory', verified: true, shared: true },
  { id: 'mem-yusuf', name: 'Yusuf Baloch', initials: 'YB', branch: 'Diaspora — Gulf', location: 'Logistics manager', role: 'Member', bio: 'Supporting the family business fund from Dubai.', tone: 'bg-jbj-forest text-jbj-ivory', shared: false },
  { id: 'mem-iram', name: 'Iram Khan', initials: 'IK', branch: 'Diaspora — UK', location: 'Manchester', role: 'Member', bio: '', tone: 'bg-jbj-gold text-[#3a2613]', shared: false }
];

export interface Post {
  id: string;
  author: string;
  initials: string;
  meta: string;
  tone: string;
  kind: string;
  body: string;
  image?: string;
  likes: number;
  comments: number;
  mine?: boolean;
}

export const initialPosts: Post[] = [
  {
    id: 'post-1',
    author: 'JBJ Committee',
    initials: 'JC',
    meta: 'Committee · 2h ago',
    tone: 'bg-jbj-emerald text-jbj-ivory',
    kind: 'Announcement',
    body: 'The year-end family lunch is confirmed for Sunday 20 December at the Mombasa Family Hall. Please RSVP by the 15th so the committee can plan catering. Bring a dish if you can — the main courses are on us.',
    image: '/images/event-eid.jpg',
    likes: 48,
    comments: 12
  },
  {
    id: 'post-2',
    author: 'Hassan Baloch',
    initials: 'HB',
    meta: 'Mtwapa · 4h ago',
    tone: 'bg-jbj-forest text-jbj-ivory',
    kind: 'Member post',
    body: 'The first water point is flowing at Mtwapa. My mother walked there this morning and came back with a full jerrycan — no queue, no waiting. JazakumAllahu Khairan to everyone who gave.',
    likes: 31,
    comments: 7
  }
];

export interface JamEvent {
  id: string;
  title: string;
  day: string;
  month: string;
  weekday: string;
  time: string;
  venue: string;
  tag: string;
  tagTone: 'green' | 'gold' | 'plain';
  confirmed: number;
  maybe: number;
  capacity: number;
}

export const events: JamEvent[] = [
  { id: 'evt-gathering', title: 'Year-end family gathering', day: '20', month: 'DEC', weekday: 'Sunday', time: '18:30 EAT', venue: 'Mombasa Family Hall, Jamnagar House', tag: 'Family gathering', tagTone: 'green', confirmed: 3, maybe: 1, capacity: 220 },
  { id: 'evt-isra', title: "Isra' and Mi'raj", day: '06', month: 'JAN', weekday: 'Tuesday', time: '19:00 EAT', venue: 'Jamnagar House Masjid', tag: 'Holy day', tagTone: 'plain', confirmed: 0, maybe: 0, capacity: 120 },
  { id: 'evt-meeting', title: 'Quarterly Jammat meeting', day: '18', month: 'JAN', weekday: 'Sunday', time: '10:00 EAT', venue: 'Committee room, Mombasa', tag: 'Committee', tagTone: 'green', confirmed: 0, maybe: 0, capacity: 40 },
  { id: 'evt-ramadan', title: 'First day of Ramadan', day: '08', month: 'FEB', weekday: 'Sunday', time: 'All day', venue: 'Community iftar sign-up opens', tag: 'Religious', tagTone: 'plain', confirmed: 0, maybe: 0, capacity: 0 }
];

export interface Thread {
  id: string;
  name: string;
  initials: string;
  tone: string;
  preview: string;
  time: string;
  members: string;
  messages: { from: string; text: string; time: string; mine?: boolean; who?: string; initials?: string; tone?: string }[];
}

export const threads: Thread[] = [
  {
    id: 'thr-committee',
    name: 'JBJ Committee',
    initials: 'JC',
    tone: 'bg-jbj-emerald text-jbj-ivory',
    preview: 'JazakAllah khair. I’ll coordinate the food list.',
    time: '10:44',
    members: '6 members · 2 online',
    messages: [
      { from: 'them', who: 'Committee Secretary', initials: 'JC', tone: 'bg-jbj-emerald text-jbj-ivory', text: 'Assalamu Alaikum. The hall is booked for Sunday 20 December. We have 220 places and the caterer needs final numbers by the 15th.', time: '10:42' },
      { from: 'me', text: 'JazakAllah khair. I’ll coordinate the food list and confirm the Mombasa households by Friday.', time: '10:44 · Read' },
      { from: 'them', who: 'Maryam Baloch', initials: 'MB', tone: 'bg-jbj-terracotta text-white', text: 'I can bring three trays of biryani and the date cake. Please add me to the list.', time: '10:46' },
      { from: 'them', who: 'Salim Baloch', initials: 'SB', tone: 'bg-jbj-gold text-[#3a2613]', text: 'I’ll bring the old family photographs for the archive table.', time: '10:49' },
      { from: 'me', text: 'Perfect. I’ll send the final list to the caterer on Friday morning.', time: '10:51 · Delivered' }
    ]
  },
  {
    id: 'thr-salim',
    name: 'Salim Baloch',
    initials: 'SB',
    tone: 'bg-jbj-gold text-[#3a2613]',
    preview: 'The old photographs are scanned — I’ll bring them.',
    time: '09:12',
    members: 'Online',
    messages: [
      { from: 'them', who: 'Salim Baloch', initials: 'SB', tone: 'bg-jbj-gold text-[#3a2613]', text: 'Assalamu Alaikum Fatima. I have scanned the old photographs from the archive. Shall I bring the originals on Sunday?', time: '09:10' },
      { from: 'me', text: 'Wa Alaikum Assalam. Please do — the children will love seeing them.', time: '09:12 · Read' }
    ]
  },
  {
    id: 'thr-maryam',
    name: 'Maryam Baloch',
    initials: 'MB',
    tone: 'bg-jbj-terracotta text-white',
    preview: 'Can we move the welfare visit to Thursday?',
    time: 'Yesterday',
    members: 'Away',
    messages: [
      { from: 'them', who: 'Maryam Baloch', initials: 'MB', tone: 'bg-jbj-terracotta text-white', text: 'Assalamu Alaikum. Can we move the welfare visit to Thursday morning? Thursday suits the family better.', time: 'Yesterday' },
      { from: 'me', text: 'Wa Alaikum Assalam. Thursday works. I will confirm with the family tonight.', time: 'Yesterday · Read' }
    ]
  }
];

export const notifications = [
  { id: 'n1', kind: 'membership', title: 'Welcome to JBJ', body: 'Assalamu Alaikum. Your JBJ account is ready. May this platform strengthen our family.', time: '46m ago', unread: true, icon: 'spark' },
  { id: 'n2', kind: 'events', title: 'Year-end gathering — save the date', body: 'The JBJ year-end family gathering is confirmed. Please RSVP in the Events calendar.', time: '28 Nov 2026', unread: true, icon: 'calendar' },
  { id: 'n3', kind: 'polls', title: 'New family poll: next gathering date', body: 'Choose every weekend you could attend. Voting closes in twelve days.', time: '24 Nov 2026', unread: true, icon: 'chart' },
  { id: 'n4', kind: 'finance', title: 'Zakat fund closes at the end of Ramadan', body: 'Please complete Zakat payments before the last day of Ramadan. Zakat remains a separate fund.', time: '22 Nov 2026', unread: true, icon: 'heart' },
  { id: 'n5', kind: 'projects', title: 'Mtwapa water project passes 75%', body: 'The family has now funded over three quarters of the Mtwapa clean water project.', time: '19 Nov 2026', unread: true, icon: 'folder' },
  { id: 'n6', kind: 'announcements', title: 'Quarterly Jammat meeting', body: 'The quarterly meeting is coming up. Review the agenda and let the secretary know of any additions.', time: '16 Nov 2026', unread: true, icon: 'megaphone' },
  { id: 'n7', kind: 'family', title: 'School kit applications are open', body: 'Applications for the termly school kit close ten days before term begins.', time: '4 Nov 2026', unread: true, icon: 'gift' }
];

export const memberRequests = [
  { id: 'req-1', name: 'Iram Khan', initials: 'IK', tone: 'bg-jbj-gold text-[#3a2613]', detail: 'Pharmacist · Manchester', branch: 'Diaspora — UK', invitedBy: 'Aisha Khan' },
  { id: 'req-2', name: 'Mohamed Zain', initials: 'MZ', tone: 'bg-jbj-terracotta text-white', detail: 'Teacher · Mombasa', branch: 'Mombasa', invitedBy: 'Hassan Baloch' },
  { id: 'req-3', name: 'Nasser Khan', initials: 'NK', tone: 'bg-jbj-forest text-jbj-ivory', detail: 'Engineer · Nairobi', branch: 'Nairobi', invitedBy: 'Zainab Baloch' },
  { id: 'req-4', name: 'Safiya Baloch', initials: 'SB', tone: 'bg-jbj-bronze text-white', detail: 'Student · Lamu', branch: 'Lamu', invitedBy: 'Salim Baloch' }
];

export const prayerTimes = [
  { name: 'Fajr', time: '04:49' },
  { name: 'Dhuhr', time: '12:15' },
  { name: 'Asr', time: '15:42' },
  { name: 'Maghrib', time: '18:26', active: true },
  { name: 'Isha', time: '19:37' }
];
