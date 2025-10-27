import { parentPort, workerData, isMainThread } from 'node:worker_threads';
import { Logger } from '../../utils/logging.js';
import { Job, WorkerConfig } from '../types/pool.js';
import { STATE, WorkerResponse } from '../types/worker.js';
import { OllamaClient, OllamaConfig } from '../llm-clients/ollama.client.js';
import { DigitalOceanAIClient, DOAIConfig } from '../llm-clients/digital-ocean.client.js';
import { LLMClientConfig } from '../types/client.js';
import { createRedisInstance, RedisClient } from '../../redis.js';
import { getWorkerJob, getWorkerStatus, setWorkerJob, setWorkerStatus } from './utilities.js';
import { StateChart,  } from '@tkottke90/statecharts';
import { StateChartMixin } from './statechart.js';
import { AgentArgs, BaseAgent } from './base.js';
import { LlmMixin } from './llm.js';
import { RedisMixin } from './redis.js';

const AGENT_NAME = 'name';
const AGENT_STATECHART_FILE = 'statechart'
const AGENT_STATECHART_VERSION = 'statechart_version'
const AGENT_STATECHART_SNAPSHOT = 'statechart_snapshot';

class Agent extends LlmMixin(RedisMixin(StateChartMixin(BaseAgent))) {

  async handleBuildContext() {}
  
  async handleCallLLM(): Promise<void> {
    try {
      const llmClient = this.llmClients.get('default');
      const response = await llmClient.chat({
        messages: this.statechart.data.messageHistory,
        temperature: 0.7,
        max_tokens: 500,
        model: ''
      });
      
      this.statechart.data.llmResponse = response;
      this.statechart.addEvent({
        name: 'llm_response_received',
        type: 'external',
        invokeid: '',
        origin: '',
        origintype: '',
        sendid: '',
        data: {
          message: response.content
        }
      });
    } catch (error) {
      this.statechart.data.llmError = error.message;
      this.statechart.send({ type: 'llm_error' });
    }
  }

  async handleFinalize() {}
  async handleIntake() {}
  async handleObserve() {}
  async handleRespond() {}
  async handleRouter() {}


  public async initialize(): Promise<void> {
    // Load all the modules
    await super.initialize();

    // Record the statechart file in redis
    await this.setWorkerVariable(AGENT_NAME, this.agentConfig.name);
    await this.setWorkerVariable(AGENT_STATECHART_FILE, this.agentConfig.statechart);
    await this.setWorkerVariable(AGENT_STATECHART_VERSION, '1.0.0')

    // TODO[Future] - Monitor for a statechart version upgrade

    // Check of existing state snapshot
    const snapshot = (await this.getWorkerVariable(AGENT_STATECHART_SNAPSHOT)) ?? ''

    if (snapshot) {
      // Reload the statechart
      this.loadStatechart({
        persistence: snapshot
      });

      const state = this.statechart.toJSON().state; 
      await this.statechart.macrostep(state)
    } else {
      // Initialize the statechart
      await this.statechart.execute({
        data: {}
      })  
    }
    
    await this.setWorkerVariable(AGENT_STATECHART_SNAPSHOT, JSON.stringify(this.statechart))
    this.logger.info('State Chart Initialized')
  }



  onMessage() {

  }



}

/**
 * Class containing all the logic for a worker. This way we can
 * contain common properties across the lifetime of a worker.
 */
class Worker {
  readonly id: string;
  status: STATE = STATE.INITIALIZING;

  readonly statechart?: StateChart;

  llmClients: Map<string, OllamaClient | DigitalOceanAIClient> = new Map();
  redisClient!: RedisClient;

  constructor(
    private readonly config: WorkerConfig,
    private readonly logger: Logger,
  ) {
    this.id = config.workerId;


    if (config.statechart) {
      this.statechart = StateChart.fromXML(config.statechart);
    }
  }

  async initialize() {
    await this.setupLLMClients();
    await this.setupRedis();
  }

  /**
   * Handle messages from the Job Queue.  The job is loaded from the 
   * Redis database
   * @param {Object} message
   * @param {string} message.id - The job id
   */
  async onMessage(message: { id: string }) {
    this.logger.debug(`Received Job: ${message.id}`);
    
    await this.setStatus(STATE.BUSY);
    await setWorkerJob(this.id, message.id, this.redisClient);

    await this.processJob(message.id);
  }

  async processJob(jobId: string) {
    this.logger.debug(`Started Processing Job ${jobId}`);
    const job = await this.loadJob(jobId);

    // TODO: Job Processing

    this.logger.debug(`Finished Processing Job ${job.jobId}`);
    await this.setStatus(STATE.IDLE);
    await setWorkerJob(this.id, '', this.redisClient);

    // Respond to Pool
    const response: WorkerResponse = {
      action: 'response:complete',
      job: jobId
    }

    parentPort?.postMessage(response)
  } 


  private async setStatus(state: STATE) {
    this.status = state;
    await setWorkerStatus(this.id, state, this.redisClient);
  }

  /**
   * Load the LLM Clients from the config file so that they can be used
   * to process jobs.
   */
  private async setupLLMClients() {
    const llmClients = new Map<string, OllamaClient | DigitalOceanAIClient>();
    for (const [name, clientConfig] of Object.entries<LLMClientConfig>(this.config.llmClients)) {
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
  }

  /**
   * Redis is used to manage the worker and jobs that the worker is working
   * on.  This function sets up the redis client AND handles loading any
   * in-progress work the worker was working on.
   */
  private async setupRedis() {
    this.redisClient = createRedisInstance(this.config.redis, this.logger);

    this.redisClient.on('error', err => this.logger.error('Redis Error', err));

    await this.redisClient.connect();

    // Pull worker status from redis
    this.status = await getWorkerStatus(this.id, this.redisClient);

    if (this.status === STATE.BUSY) {
      // Get the job id
      const jobId = await getWorkerJob(this.id, this.redisClient);

      if (jobId) {
        this.logger.debug(`Resuming Job ${jobId}`);
        await this.processJob(jobId);
      } else {
        this.logger.error(`Worker started in BUSY state but no job id found`);
        await this.setStatus(STATE.IDLE);
      }

    }
    
    this.logger.debug(`Redis Client Initialized`);
  }

  /**
   * Helper job to load a job from Redis.
   * @param jobId - The job id to load
   * @returns The job data
   * @throws Error if the job is not found
   */
  private async loadJob(jobId: string) {
    const [ jobKey ] = await this.redisClient.keys(`job:${jobId}*`);

    if (!jobKey) {
      throw new Error(`Job not found: ${jobId}`);
    }

    const job = await this.redisClient.get(jobKey) as string;

    
    return JSON.parse(job) as Job;
  }
}

async function main() {
  const workerConfig = JSON.parse(workerData) as AgentArgs;

  const logger = new Logger('Worker');

  // Setup the global thread tag so other modules can use it
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (global as any).threadTag = workerConfig.id;

  const worker = new Agent(
    workerConfig.id,
    workerConfig.config,
    workerConfig.redisConfig,
    workerConfig.llmClientsConfig,
    logger
  )
  await worker.initialize();

  parentPort?.on('message', worker.onMessage.bind(worker));

  logger.debug(`Worker started - Worker-${workerConfig.id}`);

  parentPort?.postMessage({ action: 'response:ready' });
}

if (!isMainThread) {
  main();
} else {
  console.warn('This should run in a worker thread');
}

process.on('uncaughtException', (err) => {
  console.error(err);
  parentPort?.postMessage('I am broken')
})