import type { ZentraAPI } from './shared/types';

declare global {
  interface Window {
    zentraAPI: ZentraAPI;
  }
}

export {};
