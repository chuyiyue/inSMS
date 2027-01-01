import { describe, expect, it } from "vitest";
import { computeNextVersion, singaporeDateParts } from "../scripts/release-version.mjs";
import {
  SEMVER_VERSION,
  resolveAppVersion,
  resolveCommit,
  resolveDeployedAt,
} from "../src/version";

describe("release version numbering", () => {
  const jan2 = { yy: "27", mm: "01", dd: "02" };

  it("starts at .1 when no tag exists today", () => {
    expect(computeNextVersion(jan2, [])).toBe("27.01.02.1");
  });

  it("continues past the highest x today, gaps included", () => {
    expect(computeNextVersion(jan2, ["v27.01.02.1", "v27.01.02.3"])).toBe("27.01.02.4");
  });

  it("ignores other days and malformed tags", () => {
    expect(
      computeNextVersion(jan2, [
        "v27.01.01.9",
        "v27.01.02",
        "v27.01.02.0",
        "v27.01.02.x",
        "27.01.02.7",
        "v0.2.67",
      ]),
    ).toBe("27.01.02.1");
  });

  it("keeps month/day zero-padded and x unpadded past 9", () => {
    expect(computeNextVersion(jan2, ["v27.01.02.10"])).toBe("27.01.02.11");
    expect(computeNextVersion({ yy: "27", mm: "12", dd: "31" }, [])).toBe("27.12.31.1");
  });

  it("dates by Asia/Singapore, not the runner timezone", () => {
    // 2027-01-01T16:30:00Z is already 2027-01-02 00:30 in Singapore.
    expect(singaporeDateParts(new Date("2027-01-01T16:30:00Z"))).toEqual({
      yy: "27",
      mm: "01",
      dd: "02",
    });
    expect(singaporeDateParts(new Date("2027-01-01T15:59:59Z"))).toEqual({
      yy: "27",
      mm: "01",
      dd: "01",
    });
  });
});

describe("version resolvers", () => {
  it("shows the injected date version and falls back to dev", () => {
    expect(resolveAppVersion({ APP_VERSION: "27.01.02.1" })).toBe("27.01.02.1");
    expect(resolveAppVersion({ APP_VERSION: " 27.01.02.2 " })).toBe("27.01.02.2");
    expect(resolveAppVersion({})).toBe("dev");
    expect(resolveAppVersion(undefined)).toBe("dev");
    expect(resolveAppVersion({ APP_VERSION: "  " })).toBe("dev");
  });

  it("keeps commit and deployedAt beside the version", () => {
    const env = { COMMIT: "1f8b7d8", DEPLOYED_AT: "2027-01-02T00:30:00+08:00" };
    expect(resolveCommit(env)).toBe("1f8b7d8");
    expect(resolveDeployedAt(env)).toBe("2027-01-02T00:30:00+08:00");
    expect(resolveCommit({})).toBeNull();
    expect(resolveDeployedAt(undefined)).toBeNull();
  });

  it("keeps the package.json semver mirror for protocol fields", () => {
    expect(SEMVER_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
