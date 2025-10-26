import * as z from "zod";

export const DiscordConfigSchema = z.object({
  token: z.string().min(1),
  inviteUrl: z.string().optional(),
  llmClient: z.string().min(1),
});

export type DiscordConfig = z.infer<typeof DiscordConfigSchema>;

export const LLMClientConfigSchema = z.object({
  engine: z.string().min(1),
  baseUrl: z.string().min(1),
  timeout: z.number().positive().int().default(30000),
  headers: z.record(z.string(), z.string()).default({}),
  auth: z
    .object({
      // Adds an HTTP Basic Auth
      basic: z.string().min(1).optional(),

      // Adds an HTTP Bearer Token
      bearer: z.string().min(1).optional(),
    })
    .optional(),
});

export type LLMClientConfig = z.infer<typeof LLMClientConfigSchema>;

export const RedisConfigSchema = z.object({
  url: z.string().min(1),
  username: z.string().optional(),
  password: z.string().optional(),
  ssl: z.boolean().default(false).optional(),
});

export type RedisConfig = z.infer<typeof RedisConfigSchema>;

export const ServerSchema = z.object({
  port: z.number().positive().int().default(3000),
  host: z.string().min(1).default('localhost'),
});

export type ServerConfig = Required<z.infer<typeof ServerSchema>>;

export const WorkerPoolConfigSchema = z.object({
  min: z.number().positive().int().default(1),
  max: z.number().positive().int().default(10),
});

export const AgentSchema = z.object({
  name: z.string(),
  statechart: z.url({ protocol: /^file?$/ })
});

export const FullConfigSchema = z.object({
  server: ServerSchema.optional(),
  agents: z.array(AgentSchema).default([]),
  cache: RedisConfigSchema.default({
    url: 'http://localhost:6379'
  }),
  discord: DiscordConfigSchema,
  llmClients: z.record(
    z.string(),
    LLMClientConfigSchema
  )
})

export type AgentConfig = z.infer<typeof AgentSchema>;
export type WorkerPoolConfig = z.infer<typeof WorkerPoolConfigSchema>;
export type FullConfig = z.infer<typeof FullConfigSchema>
export type LLMClientMap = FullConfig['llmClients'];