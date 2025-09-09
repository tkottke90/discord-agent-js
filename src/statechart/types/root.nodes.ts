import z from 'zod';
import { BaseStateAttr } from './base.js';

export const DataNode = z.object({
  data: BaseStateAttr.extend({
    type: z.string().optional().default('')
  })
})

export const DataModelNode = z.object({
  datamodel: {
    children: z.array(DataNode)
  }
})

export const LogNode = z.object({
  log: BaseStateAttr.extend({
    level: z.string().optional().default('info')
  })
})

export type DataModel = z.infer<typeof DataModelNode>