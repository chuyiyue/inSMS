// Release identity, single source of truth.
//
// Production shows a Singapore-date version YY.MM.DD.x (x = how many
// successful production deploys that day). The deploy workflow computes it
// with scripts/release-version.mjs and injects it as the APP_VERSION Worker
// var, together with COMMIT and DEPLOYED_AT. Nothing else may format a date
// version; every surface reads it through the resolvers below. A run without
// the injected var (local dev, tests) shows "dev" and never impersonates a
// production number.
//
// package.json keeps its semver as a mirror. SEMVER_VERSION is only for
// protocol fields whose clients may parse semver: MCP serverInfo.version and
// the OpenAPI info.version. The date version is not valid semver and must
// never be written into package.json.
import pkg from "../package.json";

declare global {
  interface Env {
    APP_VERSION?: string;
    COMMIT?: string;
    DEPLOYED_AT?: string;
  }
}

export const SEMVER_VERSION: string = pkg.version;

type VersionEnv =
  | { APP_VERSION?: string; COMMIT?: string; DEPLOYED_AT?: string }
  | null
  | undefined;

export function resolveAppVersion(env: VersionEnv): string {
  const injected = env?.APP_VERSION?.trim();
  return injected ? injected : "dev";
}

export function resolveCommit(env: VersionEnv): string | null {
  const value = env?.COMMIT?.trim();
  return value ? value : null;
}

export function resolveDeployedAt(env: VersionEnv): string | null {
  const value = env?.DEPLOYED_AT?.trim();
  return value ? value : null;
}
