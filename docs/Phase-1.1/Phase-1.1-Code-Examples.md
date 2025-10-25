# Phase 1.1 Code Examples

## 1. Worker Statechart Execution (src/agents/worker/index.ts)

### Replace the TODO with this:

```typescript
async processJob(jobId: string) {
  this.logger.debug(`Started Processing Job ${jobId}`);
  
  try {
    const job = await this.loadJob(jobId);
    
    // Initialize statechart for this job
    this.setupStateListeners();
    this.initializeDatamodel(job);
    
    // Start statechart execution
    this.statechart.start();
    
    // Wait for statechart to reach final state
    await this.waitForCompletion();
    
    this.logger.debug(`Finished Processing Job ${job.jobId}`);
  } catch (error) {
    this.logger.error(`Error processing job ${jobId}:`, error);
  }
  
  await this.setStatus(STATE.IDLE);
  await setWorkerJob(this.id, '', this.redisClient);
  
  const response: WorkerResponse = {
    action: 'response:complete',
    job: jobId
  };
  
  parentPort?.postMessage(response);
}

private setupStateListeners() {
  this.statechart.onStateChange(async (state) => {
    this.logger.debug(`State changed to: ${state.name}`);
    await this.handleStateChange(state);
  });
}

private async handleStateChange(state: any) {
  switch(state.name) {
    case 'intake':
      await this.handleIntake();
      break;
    case 'router':
      await this.handleRouter();
      break;
    case 'buildContext':
      await this.handleBuildContext();
      break;
    case 'callLLM':
      await this.handleCallLLM();
      break;
    case 'respond':
      await this.handleRespond();
      break;
    case 'observe':
      await this.handleObserve();
      break;
    case 'finalize':
      await this.handleFinalize();
      break;
    case 'done':
      this.logger.debug('Job processing complete');
      break;
  }
}

private initializeDatamodel(job: Job) {
  const payload = job.data.payload;
  
  this.statechart.data.jobId = job.jobId;
  this.statechart.data.channelId = payload.channelId;
  this.statechart.data.userId = payload.userId;
  this.statechart.data.messageId = payload.messageId;
  this.statechart.data.messageContent = 
    payload.messages[payload.messages.length - 1].content;
  this.statechart.data.botMentioned = 
    payload.response === RESPONSE_TYPE.SEND_CHANNEL;
  this.statechart.data.startTime = Date.now();
}

private waitForCompletion(): Promise<void> {
  return new Promise((resolve) => {
    const checkCompletion = () => {
      if (this.statechart.state.name === 'done') {
        resolve();
      } else {
        setTimeout(checkCompletion, 100);
      }
    };
    checkCompletion();
  });
}
```

---

## 2. State Handlers (src/agents/worker/statechart-handlers.ts)

### New file with handler functions:

```typescript
import { Logger } from '../../utils/logging.js';
import { StateChart } from '@tkottke90/statecharts';
import { RedisClient } from '../../redis.js';
import { OllamaClient, DigitalOceanAIClient } from '../llm-clients/index.js';

export class StatechartHandlers {
  constructor(
    private statechart: StateChart,
    private logger: Logger,
    private redisClient: RedisClient,
    private llmClients: Map<string, OllamaClient | DigitalOceanAIClient>,
  ) {}

  async handleIntake(): Promise<void> {
    this.logger.debug('Handling intake state');
    // Data already populated in initializeDatamodel
    this.statechart.send({ type: 'job_loaded' });
  }

  async handleRouter(): Promise<void> {
    this.logger.debug('Handling router state');
    
    const { messageContent, botMentioned } = this.statechart.data;
    
    // Simple MVP router logic
    const shouldRespond = 
      botMentioned ||
      messageContent.includes('?') ||
      messageContent.includes('!');
    
    this.statechart.data.shouldRespond = shouldRespond;
    this.statechart.data.routerReason = shouldRespond 
      ? 'Matched response criteria'
      : 'No response criteria met';
    
    if (shouldRespond) {
      this.logger.debug('Router decision: RESPOND');
      this.statechart.send({ type: 'should_respond' });
    } else {
      this.logger.debug('Router decision: OBSERVE');
      this.statechart.send({ type: 'should_observe' });
    }
  }

  async handleBuildContext(): Promise<void> {
    this.logger.debug('Handling buildContext state');
    
    try {
      const { channelId } = this.statechart.data;
      
      // Fetch message history from Redis
      const history = await this.fetchMessageHistory(channelId, 20);
      
      this.statechart.data.messageHistory = history;
      this.statechart.data.systemPrompt = this.getSystemPrompt();
      this.statechart.data.contextAssembled = true;
      
      this.statechart.send({ type: 'context_ready' });
    } catch (error) {
      this.logger.error('Error building context:', error);
      this.statechart.data.llmError = (error as Error).message;
      this.statechart.send({ type: 'context_error' });
    }
  }

  async handleCallLLM(): Promise<void> {
    this.logger.debug('Handling callLLM state');
    
    try {
      const llmClient = this.llmClients.get('default');
      if (!llmClient) {
        throw new Error('No LLM client available');
      }
      
      const response = await llmClient.chat({
        messages: this.statechart.data.messageHistory,
        temperature: 0.7,
        max_tokens: 500,
      });
      
      this.statechart.data.llmResponse = response;
      this.statechart.send({ type: 'llm_response_received' });
    } catch (error) {
      this.logger.error('Error calling LLM:', error);
      this.statechart.data.llmError = (error as Error).message;
      this.statechart.send({ type: 'llm_error' });
    }
  }

  async handleRespond(): Promise<void> {
    this.logger.debug('Handling respond state');
    
    try {
      const { channelId, llmResponse } = this.statechart.data;
      
      // Send to Discord (implementation depends on Discord client)
      // This is a placeholder - actual implementation in worker
      this.statechart.data.discordResponse = {
        sent: true,
        timestamp: Date.now(),
      };
      
      this.statechart.send({ type: 'message_sent' });
    } catch (error) {
      this.logger.error('Error sending response:', error);
      this.statechart.data.responseError = (error as Error).message;
      this.statechart.send({ type: 'send_error' });
    }
  }

  async handleObserve(): Promise<void> {
    this.logger.debug('Handling observe state');
    
    const { userId, channelId, messageContent } = this.statechart.data;
    this.logger.debug(
      `Observing message from ${userId} in ${channelId}: "${messageContent.slice(0, 50)}..."`
    );
    
    this.statechart.send({ type: 'observation_logged' });
  }

  async handleFinalize(): Promise<void> {
    this.logger.debug('Handling finalize state');
    
    const processingTime = Date.now() - this.statechart.data.startTime;
    
    this.logger.info(
      `Job ${this.statechart.data.jobId} completed in ${processingTime}ms`
    );
  }

  // Helper methods
  
  private async fetchMessageHistory(
    channelId: string,
    limit: number
  ): Promise<any[]> {
    // Fetch from Redis
    // Return formatted messages for LLM
    return [];
  }

  private getSystemPrompt(): string {
    return `You are a helpful Discord bot assistant. Be concise and friendly.`;
  }
}
```

---

## 3. Pool Update (src/agents/pool.ts)

### Update addWorker method:

```typescript
public addWorker(workerId: string = crypto.randomUUID()) {
  this.logger.debug(`Adding Worker ${workerId}`);

  // Load statechart XML
  const statechartXML = this.loadStatechartXML();

  const workerConfig: WorkerConfig = {
    workerId,
    redis: ConfigurationFile.get<RedisConfig>('cache'),
    llmClients: ConfigurationFile.get<LLMClientMap>('llmClients'),
    statechart: statechartXML,  // Add this line
  };

  const worker = new Worker('./src/agents/worker/index.js', { 
    workerData: JSON.stringify(workerConfig) 
  });

  // ... rest of method
}

private loadStatechartXML(): string {
  const fs = require('fs');
  const path = require('path');
  
  const statechartPath = path.join(
    process.cwd(),
    'statecharts',
    'base-agent.xml'
  );
  
  return fs.readFileSync(statechartPath, 'utf-8');
}
```

---

## 4. Types Update (src/agents/types/pool.ts)

### Already has statechart property:

```typescript
export interface WorkerConfig {
  workerId: string;
  redis: RedisConfig;
  llmClients: LLMClientMap;
  statechart: string;  // ✅ Already present
}
```

No changes needed!

---

## 5. Statechart XML (statecharts/base-agent.xml)

See **Phase-1.1-Statechart-XML.md** for complete XML structure.

---

## Integration Points

### Discord Message → Job
```typescript
// In src/discord/message.events.ts (already exists)
getPool().addJob({
  engine: 'digitalocean',
  data: {
    action: 'chat',
    payload: {
      channelId: message.channelId,
      userId: message.author.id,
      messageId: message.id,
      response: hasMention ? RESPONSE_TYPE.SEND_CHANNEL : RESPONSE_TYPE.SEND_USER,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: message.content },
      ],
    },
  },
})
```

### Job → Worker Processing
```typescript
// Worker receives job from pool
// Loads from Redis
// Processes through statechart
// Returns response to pool
```

### Worker → Discord Response
```typescript
// In handleRespond()
// Send message to Discord channel
// Store response in datamodel
// Transition to finalize
```

