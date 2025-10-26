/**
 * Worker Utilities
 * 
 * These are helper functions for managing workers 
 */

import { RedisClient } from '../../redis.js';
import { STATE } from '../types/worker.js';

type WorkerStatusKey = `worker:${string}:status`;

export async function purgeWorker(redisClient: RedisClient, workerId: string) {
  const keys = await redisClient.keys(`worker:${workerId}:*`);

  const result = await Promise.all(
    keys.map(key => {
      return redisClient.del(key)
    })
  );

  return result.reduce((output, item) => output + item, 0);
}

export async function getAllWorkers(redisClient: RedisClient) {
  const workerStatusKeys = await redisClient.keys('worker:*:name') as WorkerStatusKey[];

  return workerStatusKeys.map(key => key.split(':')[1] as string);
}

/**
 * Returns the list of jobs actively being worked on by workers.
 * @param redisClient 
 * @returns 
 */
export function getActiveWorkers(redisClient: RedisClient) {
  return redisClient.get('worker:*:job');
}

export function getWorkerJob(
  workerId: string,
  redisClient: RedisClient,
) {
  const workerJobKey = `worker:${workerId}:job`;
  return redisClient.get(workerJobKey);
}

export async function getWorkerStatus(
  workerId: string,
  redisClient: RedisClient,
) {
  const workerStatusKey = `worker:${workerId}:status`;
  
  const keyExists = (await redisClient.keys(workerStatusKey)).length > 0;

  if (!keyExists) {
    await redisClient.set(workerStatusKey, STATE.IDLE);
    return STATE.IDLE;
  }
  
  
  return redisClient.get(workerStatusKey).then(status => status as STATE || STATE.IDLE);
}

export async function getWorkerName(redisClient: RedisClient, id: string) {
  const workerNameKey = `worker:${id}:name`;

  const keyExists = (await redisClient.keys(workerNameKey)).length > 0;

  if (!keyExists) {
    await redisClient.set(workerNameKey, '');
    return '';
  }
  
  
  return redisClient.get(workerNameKey);
}



export function setWorkerJob(
  workerId: string,
  jobId: string,
  redisClient: RedisClient,
) {
  const workerJobKey = `worker:${workerId}:job`;
  return redisClient.set(workerJobKey, jobId);
}

export function setWorkerStatus(
  workerId: string,
  status: STATE,
  redisClient: RedisClient,
) {
  const workerStatusKey = `worker:${workerId}:status`;
  return redisClient.set(workerStatusKey, status);
}