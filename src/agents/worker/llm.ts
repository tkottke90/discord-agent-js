import { AgentConstructor } from "./base.js";
import { DigitalOceanAIClient, DOAIConfig } from "../llm-clients/digital-ocean.client.js";
import { OllamaClient, OllamaConfig } from "../llm-clients/ollama.client.js";
import { LLMClientConfig } from "../types/client.js";


export function LlmMixin<TBase extends AgentConstructor>(Base: TBase) {
  return class ClassWithLlmClients extends Base {
    // Tell typescript not to worry about this variable initialization
    llmClients: Map<string, OllamaClient | DigitalOceanAIClient> = new Map();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    constructor(...args: any[]) {
      super(...args);

      this.initializationRegistry.push(async () => {
        const llmClients = new Map<string, OllamaClient | DigitalOceanAIClient>();
        for (const [name, clientConfig] of Object.entries<LLMClientConfig>(this.llmClientsConfig)) {
          switch(clientConfig.engine) {
            case 'ollama':
              llmClients.set(name, new OllamaClient(clientConfig as OllamaConfig));
              break;
            case 'digitalocean':
              llmClients.set(name, new DigitalOceanAIClient(clientConfig as DOAIConfig));
              break;
            default:
              this.logger.error(`Unknown LLM engine: ${clientConfig.engine}`);
              break;
          }
        }
        
        this.logger.debug(`LLM Clients Initialized: ${[...llmClients.keys()]}`);
      });
    }
  }
}