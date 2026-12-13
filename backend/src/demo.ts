import './env.js';
import { randomBytes } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';
import { demoConfig } from './demoConfig.js';

const lineup = [
  [
    'MUSIC',
    'Monsoon Afterglow',
    'Phoenix Marketcity, Pune',
    'Music',
    5,
    19,
    '1499.95',
    86,
  ],
  [
    'TECH',
    'Dev Summit India',
    'BIEC, Bengaluru',
    'Technology',
    8,
    10,
    '899.00',
    124,
  ],
  [
    'SPORT',
    'Cricket Under Lights',
    'Wankhede Stadium, Mumbai',
    'Sports',
    12,
    18,
    '1200.00',
    42,
  ],
  [
    'COMEDY',
    'The Late Laugh Club',
    'The Habitat, Mumbai',
    'Comedy',
    15,
    20,
    '499.00',
    18,
  ],
  [
    'CLAY',
    'Clay & Coffee',
    'Clay Station, Bengaluru',
    'Workshops',
    18,
    11,
    '1350.00',
    0,
  ],
  [
    'PLAY',
    'A Midsummer Night’s Dream',
    'Prithvi Theatre, Mumbai',
    'Theatre',
    22,
    19,
    '750.00',
    59,
  ],
  [
    'JAZZ',
    'Sunday Jazz Sessions',
    'The Piano Man, New Delhi',
    'Music',
    28,
    17,
    '0.00',
    75,
  ],
  [
    'DESIGN',
    'Design Systems Meetup',
    'T-Hub, Hyderabad',
    'Technology',
    33,
    14,
    '350.00',
    36,
  ],
  [
    'FEST',
    'Indie by the Sea',
    'Kala Academy, Panaji',
    'Music',
    40,
    18,
    '999.00',
    152,
  ],
] as const;

async function startDemo() {
  const { url, email, password } = demoConfig(process.env);
  // Bind the singleton before importing the app or constructing any adapter.
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  const { prisma } = await import('./prisma.js');
  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { role: true, passwordHash: true },
    });
    if (existing) {
      if (
        existing.role !== 'ADMIN' ||
        !(await verify(existing.passwordHash, password))
      )
        throw new Error('Account conflict.');
    } else {
      const passwordHash = await hash(password, { type: argon2id });
      await prisma.user.create({
        data: { name: 'Eventora Demo', email, passwordHash, role: 'ADMIN' },
      });
    }

    await prisma.event.createMany({
      skipDuplicates: true,
      data: lineup.map(
        ([
          code,
          name,
          venue,
          category,
          days,
          hour,
          ticketPrice,
          availableSeats,
        ]) => {
          const dateTime = new Date(Date.now() + days * 86400000);
          dateTime.setUTCHours(hour - 6, 30, 0, 0);
          return {
            eventCode: 'DEMO-' + code,
            name,
            venue,
            category,
            dateTime,
            ticketPrice,
            availableSeats,
          };
        },
      ),
    });
    const { app } = await import('./app.js');
    const server = app.listen(3000, '127.0.0.1', () =>
      console.log('Local Eventora demo API ready on port 3000.'),
    );
    server.on('error', () => {
      console.error('Cannot start the demo server on port 3000.');
      process.exitCode = 1;
      void prisma.$disconnect();
    });
  } catch (error) {
    await prisma.$disconnect();
    throw error;
  }
}

startDemo().catch(() => {
  console.error(
    'Demo unavailable. Check the isolated local configuration, migrated schema and original admin credentials.',
  );
  process.exitCode = 1;
});
