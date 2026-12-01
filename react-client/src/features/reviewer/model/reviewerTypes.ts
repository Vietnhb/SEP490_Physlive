export type Version = {
  id: string;
  schemaId: string;
  version: string;
  lifecycleStatus: string;
  name?: string;
  topic?: string;
  definition?: unknown;
  definitionChecksum?: string;
  recordVersion?: number;
  createdAt: string;
  createdByName?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
};
