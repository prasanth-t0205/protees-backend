export interface FabricShade {
  id: string
  name: string
  hex: string
  createdAt?: Date
  updatedAt?: Date
}

export type CreateShadeInput = Omit<FabricShade, 'id' | 'createdAt' | 'updatedAt'>
