/**
 * [INPUT]: depends on no runtime modules; defines the safe job handler contract
 * [OUTPUT]: exports job and job result types for the registry and runner
 * [POS]: React-free contract layer of src/features/jobs; shared by code and tests
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export const JOB_STATUSES = ["PENDING", "RUNNING", "SUCCESS", "FAILED", "DEAD_LETTER"] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type JobRecord = {
  id: string;
  jobKey: string;
  scope: string | null;
  status: string;
  attempts: number;
  payload: string | null;
  error: string | null;
  runAfter: Date;
  createdAt: Date;
  updatedAt: Date;
};

export type JobContext = {
  job: JobRecord;
  payload: unknown;
};

export type JobResult = {
  note?: string;
};

export type JobHandler = (context: JobContext) => Promise<JobResult | void>;

export type RunDueJobsResult = {
  claimed: number;
  succeeded: number;
  retried: number;
  deadLettered: number;
  notes: string[];
};
