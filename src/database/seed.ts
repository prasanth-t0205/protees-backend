// Run by `npx exisjs db seed` in the release phase: insert starter data here.
// Make it safe to run twice (upsert, or check first).
import type { DatabaseTaskContext } from 'exisjs/database'
import { collections } from './db'

const STARTER_CATEGORIES = [
  {
    handle: 'premium-cotton-polo-tshirts',
    title: 'Premium Cotton Polo Tshirts',
    note: 'Combed cotton · Classic collar',
  },
  {
    handle: 'premium-polyester-stripes-polo-tshirts',
    title: 'Premium Polyester Stripes Polo Tshirts',
    note: 'Yarn-dyed stripes · Performance knit',
  },
  {
    handle: 'premium-shorts',
    title: 'Premium Shorts',
    note: 'Relaxed cut · Everyday',
  },
]

const STARTER_SHADES = [
  { name: 'Red', hex: '#CD232E' },
  { name: 'Maroon', hex: '#632E3A' },
  { name: 'Ice Blue', hex: '#B0D3E7' },
  { name: 'Rama Blue', hex: '#2B3A57' },
  { name: 'Lemon Yellow', hex: '#F2DF8F' },
  { name: 'Black', hex: '#191920' },
  { name: 'Baby Pink', hex: '#E5B2BE' },
  { name: 'White', hex: '#F4F4F2' },
]

export default async function seed({ log }: DatabaseTaskContext): Promise<void> {
  const now = new Date()

  await Promise.all([
    ...STARTER_CATEGORIES.map((cat) =>
      collections.categories.updateOne(
        { handle: cat.handle },
        { $setOnInsert: { ...cat, createdAt: now } },
        { upsert: true }
      )
    ),
    ...STARTER_SHADES.map((shade) =>
      collections.shades.updateOne(
        { name: shade.name },
        { $setOnInsert: { ...shade, createdAt: now } },
        { upsert: true }
      )
    ),
    collections.settings.updateOne(
      { key: 'store' },
      {
        $setOnInsert: {
          key: 'store',
          brandName: 'Protees Premium Polo',
          tagline:
            'Premium polos and heavyweight essentials, made properly and priced honestly.',
          whatsappNumber: '919080899255',
          supportEmail: 'care@protees.in',
          supportHours: 'Mon–Sat, 10–7 IST',
          location: 'Chennai, Tamil Nadu, India',
          instagramHandle: '@proteespremiumpolo',
          updatedAt: now,
        },
      },
      { upsert: true }
    ),
  ])

  log.info('MongoDB starter seed data in place')
}
