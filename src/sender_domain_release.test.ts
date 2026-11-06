import assert from "node:assert/strict";
import test from "node:test";
import { decideRelease } from "./sender_domain_release.ts";

test("holds a content release until the sending domain is verified", () => {
  const decision = decideRelease(
    { domain: "updates.example.com", buildId: "build-42", releaseId: "release-2026-09" },
    { zoneId: "zone-42", verificationStatus: "pending" },
  );

  assert.deepEqual(decision, {
    state: "waiting-for-domain-verification",
    buildId: "build-42",
    releaseId: "release-2026-09",
    zoneId: "zone-42",
    verificationStatus: "pending",
  });
});
