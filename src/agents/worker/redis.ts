import { AgentConstructor } from "./base.js";
import { createRedisInstance, RedisClient } from '../../redis.js';


export function RedisMixin<TBase extends AgentConstructor>(Base: TBase) {
  return class ClassWithRedis extends Base {
    // Tell typescript not to worry about this variable initialization
    redisClient!: RedisClient;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    constructor(...args: any[]) {
      super(...args);

      this.initializationRegistry.push(async () => {
        this.redisClient = createRedisInstance(this.redisConfig, this.logger);
        
        this.redisClient.on('error', err => this.logger.error('Redis Error', err));
    
        await this.redisClient.connect();
      });
    }

    /**
     * Utility function for fetching a specific Agent/Worker information
     * by automatically appending the correct prefixes
     * @param key 
     * @returns 
     */
    getWorkerVariable(key: string) {
      const workerKey = `worker:${this.id}:${key}`;

      return this.redisClient.get(workerKey)
    }

    /**
     * Utility function for setting a specific Agent/Worker information
     * by automatically appending the correct prefixes
     * @param key The name of the property to be stored
     * @param value The value to be stored with that property
     */
    setWorkerVariable(key: string, value: string) {
      const workerKey = `worker:${this.id}:${key}`;

      this.redisClient.set(workerKey, value)
    }

  }
}