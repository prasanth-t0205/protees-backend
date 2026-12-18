import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const UploadParamsSchema = tex.object({
  filename: tex.string({ min: 1, max: 100 }),
})

export type UploadParamsDto = ResolveSchema<typeof UploadParamsSchema>
