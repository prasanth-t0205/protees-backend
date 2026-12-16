export interface Category {
  id: string
  handle: string
  title: string
  note: string
  createdAt?: Date
  updatedAt?: Date
}

export type CreateCategoryInput = Omit<Category, 'id' | 'createdAt' | 'updatedAt'>
export type UpdateCategoryInput = Partial<CreateCategoryInput>
