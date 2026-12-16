// Run by `npx exisjs db seed` in the release phase: insert starter data here.
// Make it safe to run twice (upsert, or check first).
import type { DatabaseTaskContext } from 'exisjs/database'
import { env } from '../config/env'
import { hashPassword } from '../common/auth/password'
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

const STARTER_PRODUCTS = [
  {
    slug: 'classic-pique-cotton-polo',
    name: 'Classic Pique Cotton Polo',
    category: 'Premium Cotton Polo Tshirts',
    colour: 'Black',
    price: 1299,
    mrp: 1699,
    image: 'https://kelvo.in/cdn/shop/files/234.png',
    images: ['https://kelvo.in/cdn/shop/files/234.png'],
    swatches: [
      { name: 'Black', hex: '#191920' },
      { name: 'Rama Blue', hex: '#2B3A57' },
      { name: 'White', hex: '#F4F4F2' },
    ],
    rating: 4.8,
    reviews: 412,
    label: 'Bestseller',
    description: 'Breathable 240 GSM combed cotton pique polo with a clean structured collar.',
    highlights: ['100% combed cotton pique', 'Structured rib collar', 'Pre-shrunk & colour-locked'],
    fabric: '100% combed cotton, 240 GSM.',
    fit: 'Classic',
    active: true,
  },
  {
    slug: 'yarn-dyed-stripe-performance-polo',
    name: 'Yarn-Dyed Stripe Performance Polo',
    category: 'Premium Polyester Stripes Polo Tshirts',
    colour: 'Rama Blue',
    price: 1399,
    mrp: 1899,
    image: 'https://kelvo.in/cdn/shop/files/HALFSLEEVETSHIRTSBEIGH_6.png',
    images: ['https://kelvo.in/cdn/shop/files/HALFSLEEVETSHIRTSBEIGH_6.png'],
    swatches: [
      { name: 'Rama Blue', hex: '#2B3A57' },
      { name: 'Ice Blue', hex: '#B0D3E7' },
      { name: 'Maroon', hex: '#632E3A' },
    ],
    rating: 4.9,
    reviews: 285,
    label: 'New',
    description: 'Moisture-wicking striped knit polo engineered for all-day comfort and travel.',
    highlights: ['Yarn-dyed stripe knit', 'Quick-dry breathable weave', 'Anti-curl collar'],
    fabric: 'Polyester performance knit, 210 GSM.',
    fit: 'Classic',
    active: true,
  },
  {
    slug: 'everyday-french-terry-shorts',
    name: 'Everyday French Terry Shorts',
    category: 'Premium Shorts',
    colour: 'Black',
    price: 999,
    mrp: 1399,
    image: 'https://kelvo.in/cdn/shop/files/HOODIEGREEN.png',
    images: ['https://kelvo.in/cdn/shop/files/HOODIEGREEN.png'],
    swatches: [
      { name: 'Black', hex: '#191920' },
      { name: 'Ice Blue', hex: '#B0D3E7' },
      { name: 'Maroon', hex: '#632E3A' },
    ],
    rating: 4.8,
    reviews: 318,
    label: 'New',
    description: 'Heavyweight 300 GSM French terry shorts with elasticated drawcord waist and deep pockets.',
    highlights: ['300 GSM French terry cotton', 'Elasticated waist with drawcord', 'Deep side pockets'],
    fabric: '100% combed ring-spun cotton French terry, 300 GSM.',
    fit: 'Relaxed',
    active: true,
  },
]

export default async function seed({ log }: DatabaseTaskContext): Promise<void> {
  const now = new Date()
  const adminEmail = (env.ADMIN_EMAIL ?? 'admin@protees.in').trim().toLowerCase()
  const adminPasswordHash = await hashPassword(env.ADMIN_PASSWORD ?? 'protees@admin123')

  await Promise.all([
    collections.users.updateOne(
      { email: adminEmail },
      {
        $setOnInsert: {
          name: 'Protees Admin',
          email: adminEmail,
          passwordHash: adminPasswordHash,
          role: 'admin',
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true }
    ),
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
    ...STARTER_PRODUCTS.map((product) =>
      collections.products.updateOne(
        { slug: product.slug },
        { $setOnInsert: { ...product, createdAt: now, updatedAt: now } },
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
