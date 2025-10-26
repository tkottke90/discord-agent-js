import ConfigurationFile from 'config';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { AgentConfig, FullConfig } from '../interfaces/config.js';
import * as redis from '../redis.js';
import { Logger } from '../utils/logging.js';
import { Job } from './job.js';
import { CreateJob } from './types/pool.js';
import { STATE, WorkerResponse } from './types/worker.js';
import { AgentArgs, AgentArgsSchema, AgentCreateArgs } from './worker/base.js';
import { getActiveWorkers, getAllWorkers, getWorkerName, getWorkerStatus, purgeWorker } from './worker/utilities.js';

type SharedWorkerConfig = Omit<AgentArgs, 'id' | 'config'>

export class WorkerPool {
  private workers: Map<string, Worker>;

  private logger = new Logger('WorkerPool');

  constructor() {
    this.workers = new Map();
  }

  public addWorker(workerConfig: AgentCreateArgs) {
    const parsedConfig = AgentArgsSchema.parse(workerConfig);
    
    this.logger.debug(`${workerConfig.id ? 'Restoring Worker' : 'Adding New'} Worker [${parsedConfig.id}]`);

    const workerPath = path.resolve('./src/agents/worker/index.ts');
    const worker = new Worker(
      `import('tsx/esm/api').then(({ register }) => { register(); import('${workerPath}') })`,
      {
        workerData: JSON.stringify(parsedConfig),
        eval: true
      }
    );

    // Listen for responses
    worker.on('message', async (message: WorkerResponse) => {

      switch(message.action) {
        case 'response:complete': {
          this.logger.info(`Completed Job ${message.job}`);

          // Get Job keys
          const r = await redis.getClient()

          const keys = await r.keys(`job:${message.job}:*`)

          if (keys) {
            // Remove Job from Redis
            await redis.getClient()
              .del(keys)
  
            // TODO - Archive Job
            this.logger.debug(`Deleted Job ${message.job}`)
          }

          void this.assignAvailableWorkers();

          break;
        }
        case 'response:ready': {
          const jobs = await this.getJobs();

          if (jobs.length > 0) {
            void this.assignAvailableWorkers();
          } else {
            this.logger.debug('Worker Ready - No Jobs Available')
          }
        }
      }

      this.logger.debug(`Worker Response: ${JSON.stringify(message)}`);
    });

    this.workers.set(parsedConfig.id, worker);
  }

  public async addJob(jobDetails: CreateJob) {
    const newJob = new Job(jobDetails);

    // We store the jobs in redis under the
    // job key and include
    //
    //  1. The Job ID so the worker can find it
    //  2. The priority so that the pool can organize them by priority
    //  3. The created at timestamp so the pool can organize them by time
    const jobKey = [
      'job',
      newJob.jobId,
      newJob.priority,
      newJob.createdAt,
    ].join(':');

    redis.getClient()
      .set(jobKey, JSON.stringify(newJob))
      .then(() => {
        this.logger.debug(`Job Added to Redis: ${jobKey}`);

        // Since a new job was added, we can work on assigning
        // that job to a worker
        void this.assignAvailableWorkers();
      })
      .catch(err => this.logger.error('Error adding job to Redis', err));
  }

  public async assignAvailableWorkers() {
    // Get Job Keys
    const jobList = await this.getJobs();

    // Get Jobs being worked
    const activeJobs = await getActiveWorkers(redis.getClient());

    console.dir(activeJobs);
    // const activeJobIds = activeJobs.map(job => job.split(':')[1]);
    
    for (const workerId of this.workers.keys()) {
      const status = await getWorkerStatus(workerId, redis.getClient());

      if (status === STATE.IDLE) {
        const job = jobList.filter(job => !activeJobs?.includes(job.jobId)).shift();
        if (job) {
          this.workers.get(workerId)?.postMessage({ id: job.jobId });
        }
      }
    }
  }

  public getWorker(workerId: string) {
    return this.workers.get(workerId);
  }

  public async removeWorker(workerId: string) {
    this.logger.info(`Purging Worker [WorkerId: ${workerId}]`)
    await purgeWorker(redis.getClient(), workerId)
    this.workers.delete(workerId);
  }

  public async getJobs() {
    return Job.sortListByKeys(await redis.getClient().keys('job:*')); 
  }

  public getWorkerCount() {
    return this.workers.size;
  }

  public hasWorker(workerId: string) {
    return this.workers.has(workerId);
  }

  public async initialize() {
    this.logger.debug('Initializing Worker Pool...');

    // Create part of the config that is shared across all agents
    const sharedConfig: SharedWorkerConfig = {
      redisConfig: {
        ...ConfigurationFile.get<FullConfig['cache']>('cache')
      },
      llmClientsConfig: {
        ...ConfigurationFile.get<FullConfig['llmClients']>('llmClients')
      }
    };

    // Get agent configs.  We copy it into a new array because the `config` module
    // freezes configuration so it cannot be mutated
    const agents = [ ...ConfigurationFile.get<FullConfig['agents']>('agents') ]

    // Load Existing Workers from Redis by finding all keys that match worker:*:status
    const records = await getAllWorkers(redis.getClient());

    // For each existing worker, create a worker in the pool
    for (const workerId of records) {
      // Check if the worker has a name we can link to an Agent
      const workerName = await getWorkerName(redis.getClient(), workerId);
      if (!workerName) {
        this.logger.warn(`Unable to setup worker ${workerId} - Worker not configured with a name so we cannot match to an agent config`)
        await this.removeWorker(workerId);
        continue;
      }

      // Find the agent with the same name or handle missing
      const agentConfigIndex = agents.findIndex(config => config.name === workerName);
      if (agentConfigIndex === -1) {
        this.logger.warn(`Unable to setup worker ${workerId} - No agent config matching ${workerName}`)
        await this.removeWorker(workerId);
        continue;
      }

      // Remove the config from the list so that we do not create a duplicate
      // down below when creating new workers
      const [ agentConfig ] = agents.splice(agentConfigIndex, 1);

      this.addWorker({
        ...sharedConfig,
        id: workerId,

        // We know this is set because `agentConfigIndex` is not -1
        config: agentConfig as AgentConfig 
      });
    }

    // For remaining agents, create a new worker
    for (const agentConfig of agents) {
      this.addWorker({
        ...sharedConfig,
        config: agentConfig
      });
    }

    this.logger.debug('Worker Pool Initialized');
  }

  public keys() {
    return this.workers.keys();
  }

  public async getWorkerStatus(workerId: string) {
    if (this.hasWorker(workerId)) {
      return getWorkerStatus(workerId, redis.getClient());
    }
  }

  public async shutdown() {
    this.logger.debug('Shutting down Worker Pool...');

    for (const workerId of this.workers.keys()) {
      this.logger.debug(`Terminating Worker ${workerId}`);
      this.workers.get(workerId)?.terminate();
    }
  }
}
