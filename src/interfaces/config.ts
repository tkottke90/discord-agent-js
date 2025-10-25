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
  timeout: z.number().positive().int().default(30000).optional(),
  headers: z.record(z.string(), z.string()).optional(),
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
  location: z.string().min(1),
  username: z.string().optional(),
  password: z.string().optional(),
  ssl: z.boolean().default(false).optional(),
});

export type RedisConfig = z.infer<typeof RedisConfigSchema>;

export const ServerSchema = z.object({
  port: z.number().positive().int().default(3000).optional(),
  host: z.string().min(1).default('localhost').optional(),
});

export type ServerConfig = z.infer<typeof ServerSchema>;

export const WorkerPoolConfigSchema = z.object({
  min: z.number().positive().int().default(1).optional(),
  max: z.number().positive().int().default(10).optional(),
});

export type WorkerPoolConfig = z.infer<typeof WorkerPoolConfigSchema>;

export const FullConfigSchema = z.object({
  server: ServerSchema,
  workers: z.array(WorkerPoolConfigSchema),
  cache: RedisConfigSchema,
  discord: DiscordConfigSchema,
  llmClients: z.record(
    z.string(),
    LLMClientConfigSchema
  )
})

export type FullConfig = z.infer<typeof FullConfigSchema>