import z from 'zod';

export const BaseNodeAttr = z.object({
  content: z.string().optional().default('')
})

export type Node = {
  [key: string]: z.infer<typeof BaseNodeAttr>
}

export const BaseStateAttr = BaseNodeAttr.extend({
  id: z.string().min(1)
})

export const BaseTransitionAttr = BaseNodeAttr.extend({
  event: z.string().optional().default(''),
  target: z.string().min(1)
})


