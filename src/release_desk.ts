import { createServer } from "node:http";
import { z } from "zod";
import { InfraiApiError, InfraiMailGateway } from "./infrai_mail_gateway.ts";
import { decideRelease } from "./sender_domain_release.ts";

const releaseBody = z.object({
  domain: z.string().min(1),
  buildId: z.string().min(1),
  releaseId: z.string().min(1),
});
const rotationBody = z.object({ domain: z.string().min(1) });

const apiKey = process.env.INFRAI_API_KEY;
if (!apiKey) throw new Error("Set INFRAI_API_KEY before starting the release desk");
const gateway = new InfraiMailGateway(apiKey);

const server = createServer(async (request, response) => {
  try {
    if (request.method === "POST" && request.url === "/release-events") {
      const input = releaseBody.parse(await readJson(request));
      const zoneId = await gateway.findOrAddZone(input.domain);
      await gateway.publishMailRecords(zoneId, input.domain);
      const verification = await gateway.verifySendingDomain(input.domain);
      return send(response, 200, decideRelease({ domain: input.domain, buildId: input.buildId, releaseId: input.releaseId }, { zoneId, verificationStatus: verification.verification.status }));
    }
    if (request.method === "POST" && request.url === "/dkim-rotations") {
      const input = rotationBody.parse(await readJson(request));
      const verification = await gateway.rotateDkim(input.domain);
      return send(response, 200, { domain: input.domain, verificationStatus: verification.verification.status });
    }
    return send(response, 404, { error: "Route not found" });
  } catch (error) {
    if (error instanceof z.ZodError) return send(response, 400, { error: "Invalid release event", details: error.flatten() });
    if (error instanceof InfraiApiError) return send(response, error.status >= 400 && error.status < 500 ? error.status : 502, { error: error.message, code: error.code });
    return send(response, 500, { error: "Release desk could not process this event" });
  }
});

const port = Number(process.env.PORT ?? 3000);
server.listen(port, () => console.log(`Release desk listening on http://localhost:${port}`));

function readJson(request: import("node:http").IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => { body += chunk; });
    request.on("end", () => {
      try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
    });
    request.on("error", reject);
  });
}

function send(response: import("node:http").ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "Content-Type": "application/json" });
  response.end(JSON.stringify(body));
}
