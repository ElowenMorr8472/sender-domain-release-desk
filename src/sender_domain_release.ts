export type ReleaseInput = { domain: string; buildId: string; releaseId: string };
export type SendingDomainState = { zoneId: string; verificationStatus: string };

export type ReleaseDecision =
  | { state: "ready"; buildId: string; releaseId: string; zoneId: string }
  | { state: "waiting-for-domain-verification"; buildId: string; releaseId: string; zoneId: string; verificationStatus: string };

export function decideRelease(input: ReleaseInput, domain: SendingDomainState): ReleaseDecision {
  if (domain.verificationStatus === "verified") {
    return { state: "ready", buildId: input.buildId, releaseId: input.releaseId, zoneId: domain.zoneId };
  }
  return {
    state: "waiting-for-domain-verification",
    buildId: input.buildId,
    releaseId: input.releaseId,
    zoneId: domain.zoneId,
    verificationStatus: domain.verificationStatus,
  };
}
