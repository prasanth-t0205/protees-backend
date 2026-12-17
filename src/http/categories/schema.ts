import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const CategoryParamsSchema = tex.object({
  handle: tex.string({ min: 1, max: 100 }),
})

export const CreateCategorySchema = tex.object({
  title: tex.string({ min: 1, max: 80 }),
  handle: tex.string({ min: 1, max: 80, optional: true }),
  note: tex.string({ max: 160, optional: true }),
  image: tex.string({ max: 500, optional: true }),
})

export const UpdateCategorySchema = tex.object({
  title: tex.string({ min: 1, max: 80, optional: true }),
  note: tex.string({ max: 160, optional: true }),
  image: tex.string({ max: 500, optional: true }),
})

export type CategoryParamsDto = ResolveSchema<typeof CategoryParamsSchema>
export type CreateCategoryDto = ResolveSchema<typeof CreateCategorySchema>
export type UpdateCategoryDto = ResolveSchema<typeof UpdateCategorySchema>
