import z from 'zod';
import { BaseNodeAttr, BaseStateAttr } from './base.js'; 

export const ParamNode = z.object({
  param: BaseNodeAttr.extend({
    name: z.string().min(1),
    location: z.string().optional().default('')
  })
})

export const DoneDataNode = z.object({
  donedata: BaseNodeAttr.extend({
    children: z.array(ParamNode)
  })
})

export const FinalNodeSchema = z.object({
  final: BaseStateAttr.extend({
    children: z.array(
      z.union([DoneDataNode])
    )
  })
})

export type FinalNode = z.infer<typeof FinalNodeSchema>

export const StateNodeSchema = z.object({
  state: BaseStateAttr.extend({
    children: z.record(z.string(), BaseNodeAttr)
  })
});

export type StateNode = z.infer<typeof StateNodeSchema>;