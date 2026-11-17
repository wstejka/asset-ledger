interface JobsEnvironment {
  JOBS_ENABLED?: string;
}

export default {
  scheduled(_event: { scheduledTime: number; cron: string }, env: JobsEnvironment): void {
    if (env.JOBS_ENABLED === "false") return;
    throw new Error("Daily jobs are not implemented. Keep JOBS_ENABLED=false and cron triggers empty.");
  },
};
