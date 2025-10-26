import z from "zod";
import { AgentConfig, AgentSchema, FullConfigSchema, LLMClientMap, RedisConfig, RedisConfigSchema } from "../../interfaces/config.js";
import { Logger } from "../../utils/logging.js"; 

export const AgentArgsSchema = z.object({
  id: z.string().optional().default(() => crypto.randomUUID()),
  config: AgentSchema,
  redisConfig: RedisConfigSchema,
  llmClientsConfig: FullConfigSchema.shape.llmClients
})

// eslint-disable-next-line @typescript-eslint/no-unused-vars
const AgentCreateArgsSchema = AgentArgsSchema.partial({
  id: true
})

export type AgentArgs = z.infer<typeof AgentArgsSchema>;
export type AgentCreateArgs = z.infer<typeof AgentCreateArgsSchema>;

export class BaseAgent {
  public initializationRegistry: Array<() => void | Promise<void>> = []

  constructor(
    public readonly id: string,
    public readonly agentConfig: AgentConfig,
    public readonly redisConfig: RedisConfig,
    public readonly llmClientsConfig: LLMClientMap,
    public readonly logger: Logger,
  ) {}

  /**
   * Initialize every function registered with the initialization
   */
  public async initialize() {
    for (const initFn of this.initializationRegistry) {
      await initFn.call(this);
    }
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AgentConstructor = new (...args: any[]) => BaseAgent;
