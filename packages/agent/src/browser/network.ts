import type { NetworkProfile } from '@hallway/shared';

/** CDP Network.emulateNetworkConditions values. Throughput is bytes per second. */
export interface NetworkConditions {
  offline: false;
  latency: number;
  downloadThroughput: number;
  uploadThroughput: number;
}

export const NETWORK_PROFILES: Record<Exclude<NetworkProfile, 'unthrottled'>, NetworkConditions> = {
  '4g': {
    offline: false,
    latency: 60,
    downloadThroughput: 4_000_000 / 8,
    uploadThroughput: 3_000_000 / 8,
  },
  '3g': {
    offline: false,
    latency: 300,
    downloadThroughput: 1_600_000 / 8,
    uploadThroughput: 750_000 / 8,
  },
  'slow-3g': {
    offline: false,
    latency: 2_000,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  },
};
