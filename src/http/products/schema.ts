import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

import { HEX_COLOR_RE } from '../../common/utils/strings'
import { PRODUCT_SIZES } from '../../models/Products'

export const ProductSizeSchema = tex.enum(PRODUCT_SIZES)

export const SwatchSchema = tex.object({
  name: tex.string({ min: 1, max: 60 }),
  hex: tex.string({ pattern: HEX_COLOR_RE }),
})

export const ProductsParamsSchema = tex.object({
  id: tex.string({ min: 1 }),
})

export const ProductsPaginationSchema = tex.pagination({
  defaultLimit: 20,
  maxLimit: 100,
})

export const ProductsQuerySchema = ProductsPaginationSchema.extend({
  category: tex.string({ optional: true }),
  fit: tex.enum(['Oversized', 'Classic', 'Relaxed'] as const, { optional: true }),
  active: tex.boolean({ optional: true }),
  search: tex.string({ optional: true }),
})

export const CreateProductsSchema = tex.object({
  name: tex.string({ min: 1 }),
  slug: tex.string({ min: 1, optional: true }),
  category: tex.string({ min: 1 }),
  colour: tex.string({ min: 1 }),
  price: tex.number({ min: 1 }),
  mrp: tex.number({ min: 1 }),
  image: tex.string({ min: 1, optional: true }),
  images: tex.array(tex.string({ min: 1 }), { max: 4, optional: true }),
  swatches: tex.array(SwatchSchema, { min: 1 }),
  sizes: tex.array(ProductSizeSchema, { min: 1, max: 6, optional: true }),
  rating: tex.number({ min: 0, max: 5, optional: true }),
  reviews: tex.number({ min: 0, int: true, optional: true }),
  label: tex.string({ optional: true }),
  description: tex.string({ optional: true }),
  highlights: tex.array(tex.string({ min: 1 }), { optional: true }),
  fabric: tex.string({ optional: true }),
  fit: tex.enum(['Oversized', 'Classic', 'Relaxed'] as const, { default: 'Classic' }),
  active: tex.boolean({ default: true }),
})

export const UpdateProductsSchema = tex.object({
  name: tex.string({ min: 1, optional: true }),
  slug: tex.string({ min: 1, optional: true }),
  category: tex.string({ min: 1, optional: true }),
  colour: tex.string({ min: 1, optional: true }),
  price: tex.number({ min: 1, optional: true }),
  mrp: tex.number({ min: 1, optional: true }),
  image: tex.string({ min: 1, optional: true }),
  images: tex.array(tex.string({ min: 1 }), { max: 4, optional: true }),
  swatches: tex.array(SwatchSchema, { min: 1, optional: true }),
  sizes: tex.array(ProductSizeSchema, { min: 1, max: 6, optional: true }),
  rating: tex.number({ min: 0, max: 5, optional: true }),
  reviews: tex.number({ min: 0, int: true, optional: true }),
  label: tex.string({ optional: true }),
  description: tex.string({ optional: true }),
  highlights: tex.array(tex.string({ min: 1 }), { optional: true }),
  fabric: tex.string({ optional: true }),
  fit: tex.enum(['Oversized', 'Classic', 'Relaxed'] as const, { optional: true }),
  active: tex.boolean({ optional: true }),
})

export const BulkCreateProductsSchema = tex.object({
  items: tex.array(CreateProductsSchema, { min: 1, max: 100 }),
})

export type ProductsParamsDto = ResolveSchema<typeof ProductsParamsSchema>
export type ProductsQueryDto = ResolveSchema<typeof ProductsQuerySchema>
export type CreateProductsDto = ResolveSchema<typeof CreateProductsSchema>
export type UpdateProductsDto = ResolveSchema<typeof UpdateProductsSchema>
export type BulkCreateProductsDto = ResolveSchema<typeof BulkCreateProductsSchema>
