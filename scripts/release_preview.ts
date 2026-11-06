import { decideRelease } from "../src/sender_domain_release.ts";

const event = { domain: "updates.example.com", buildId: "build-42", releaseId: "release-2026-09" };
console.log(JSON.stringify(decideRelease(event, { zoneId: "zone-demo", verificationStatus: "verified" }), null, 2));
