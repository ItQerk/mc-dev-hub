import type { McApi } from '../shared/types';

export const api: McApi = (window as unknown as { mcApi: McApi }).mcApi;
