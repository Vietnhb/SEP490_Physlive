export type ValidationRun = {
  id: string; submissionId: string; topic: string; schemaId: string; schemaVersion: string;
  solverVersion: string; passed: boolean; status: string; errorMessage?: string | null; createdAt: string;
};
