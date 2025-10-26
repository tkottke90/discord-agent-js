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

    setWorkerVariable(key: string, value: string) {
      const workerKey = `worker:${this.id}:${key}`;

      this.redisClient.set(workerKey, value)
    }

    

  }
}