export type ProductFit = 'Oversized' | 'Classic' | 'Relaxed'

export const PRODUCT_SIZES = ['S', 'M', 'L', 'XL', 'XXL', '3XL'] as const
export type ProductSize = (typeof PRODUCT_SIZES)[number]

export interface ProductSwatch {
  name: string
  hex: string
}

export interface Products {
  id: string
  slug: string
  name: string
  category: string
  colour: string
  price: number
  mrp: number
  image: string
  images: string[]
  swatches: ProductSwatch[]
  sizes?: ProductSize[]
  rating: number
  reviews: number
  label?: string
  description: string
  highlights: string[]
  fabric: string
  fit: ProductFit
  active: boolean
  createdAt: Date
  updatedAt: Date
}

export type CreateProductsInput = Omit<Products, 'id' | 'createdAt' | 'updatedAt'>
export type UpdateProductsInput = Partial<CreateProductsInput>
