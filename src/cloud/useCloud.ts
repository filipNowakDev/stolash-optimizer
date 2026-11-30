import { useSyncExternalStore } from 'react';
import type { Cloud, CloudState } from './Cloud';

const NONE: CloudState = {
  account: 'guest',
  email: null,
  sync: 'idle',
  conflicts: [],
  admin: false,
  pulled: 0,
};
const noop = () => () => undefined;

/** The account state of the cloud, or that of a guest when the build has no cloud. */
export function useCloud(cloud: Cloud | undefined): CloudState {
  return useSyncExternalStore(cloud?.subscribe ?? noop, cloud?.getState ?? (() => NONE));
}
