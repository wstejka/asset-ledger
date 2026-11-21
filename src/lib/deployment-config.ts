interface DeploymentConfiguration {
  environment?: string;
  origin?: string;
  expectedProjectRef?: string;
  supabaseUrl?: string;
  supabaseKey?: string;
}

export const deploymentTargets = {
  production: {
    workerName: "asset-ledger",
    projectRef: "kiruoobulahahucgdkgy",
    origin: "https://asset-ledger.wstejka-936.workers.dev",
  },
  preview: {
    workerName: "asset-ledger-preview",
    projectRef: "uuzarnpwhugwbqymxxoz",
    origin: "https://asset-ledger-preview.wstejka-936.workers.dev",
  },
} as const;

export function isPublicSupabaseKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  const parts = key.split(".");
  if (parts.length !== 3) return false;
  try {
    const payload: unknown = JSON.parse(globalThis.atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof payload === "object" && payload !== null && "role" in payload && payload.role === "anon";
  } catch {
    return false;
  }
}

/** Checks deployment identity and key type. Supabase still validates keys and user sessions. */
export function assertDeploymentConfiguration(config: DeploymentConfiguration, requestUrl: string): void {
  if (!config.supabaseUrl || !config.supabaseKey || !isPublicSupabaseKey(config.supabaseKey)) {
    throw new Error("Missing Supabase configuration or non-public app key.");
  }

  const url = new URL(config.supabaseUrl);
  if (config.environment === "local") {
    const localHosts = ["localhost", "127.0.0.1", "[::1]"];
    if (!localHosts.includes(url.hostname) || !localHosts.includes(new URL(requestUrl).hostname)) {
      throw new Error("Local configuration requires loopback hosts.");
    }
    return;
  }

  if (config.environment !== "preview" && config.environment !== "production") {
    throw new Error("Unknown deployment environment.");
  }

  const target = deploymentTargets[config.environment];
  if (
    config.expectedProjectRef !== target.projectRef ||
    config.origin !== target.origin ||
    url.href !== `https://${target.projectRef}.supabase.co/`
  ) {
    throw new Error("Deployment environment and Supabase project do not match.");
  }
  if (config.environment === "production" && new URL(requestUrl).origin !== target.origin) {
    throw new Error("Production configuration cannot serve a different origin.");
  }
}
