export type ProductFit = 'Oversized' | 'Classic' | 'Relaxed'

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
