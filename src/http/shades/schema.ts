import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'
import { HEX_COLOR_RE } from '../../common/utils/strings'

export const ShadeParamsSchema = tex.object({
  name: tex.string({ min: 1, max: 60 }),
})

export const CreateShadeSchema = tex.object({
  name: tex.string({ min: 1, max: 60 }),
  hex: tex.string({ pattern: HEX_COLOR_RE }),
})

export type ShadeParamsDto = ResolveSchema<typeof ShadeParamsSchema>
export type CreateShadeDto = ResolveSchema<typeof CreateShadeSchema>
