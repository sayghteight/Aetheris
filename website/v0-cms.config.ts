import { z } from 'zod'
import { defineCollection, defineConfig } from 'v0-cms/config'

export default defineConfig({
  collections: {
    roadmap: defineCollection({
      label: 'Roadmap releases',
      body: false,
      titleField: 'version',
      schema: z.object({
        version: z.string().min(1),
        order: z.number().int(),
        duration: z.string().min(1),
        status: z.enum(['planned', 'in-progress', 'completed', 'deferred']).default('planned'),
        published: z.boolean().default(true),
        objectiveEs: z.string().min(1),
        objectiveEn: z.string().min(1),
        tasksEs: z.array(z.string()),
        tasksEn: z.array(z.string()),
        doneEs: z.string().min(1),
        doneEn: z.string().min(1),
        effort: z.enum(['normal', 'high']).default('normal'),
      }),
    }),
  },
})
