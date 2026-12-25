# Put a developer-tools sending domain on the release path

A content tool can finish a build before its release email is allowed to leave. This small service records that moment: it creates or finds the DNS zone, writes the mail records with its `zone_id`, asks Infrai to verify the sending domain, and returns either `ready` or `waiting-for-domain-verification` for the release event.

Infrai keeps the handoff direct: a single `INFRAI_API_KEY` and the same API base URL cover the DNS records and the email-domain check. There is no relay application translating one provider's DNS response into another provider's mail setup.

## The release event first

Start the desk with an environment key, then post the build and release identifiers from the content pipeline.

```sh
npm install
INFRAI_API_KEY=your_key npm run dev
```

```sh
curl -X POST http://localhost:3000/release-events \
  -H 'content-type: application/json' \
  -d '{"domain":"updates.example.com","buildId":"build-42","releaseId":"release-2026-09"}'
```

The expected response after the domain check is either a release that is `ready`, or a release carrying the verification status so the developer can keep that mail event out of the publish sequence. The service uses `PUT /v1/dns/record/upsert` for the records, so repeated release events settle on the same SPF, DKIM, and DMARC entries.

## What the route does with the domain

`POST /release-events` accepts `domain`, `buildId`, and `releaseId`. The source gets the zone before it touches records, then passes that `zone_id` into each DNS write. It follows with `POST /v1/email/domain/verify`; the result is the business decision in `src/sender_domain_release.ts`.

For a selector change, call the focused maintenance route:

```sh
curl -X POST http://localhost:3000/dkim-rotations \
  -H 'content-type: application/json' \
  -d '{"domain":"updates.example.com"}'
```

It invokes the email-domain rotation operation through the same key and returns the resulting verification status. This keeps the record owner and the sending-domain operator in one release-facing view.

## A concrete local check

The unit test input is a `pending` sending-domain status for `build-42`. Its expected result is `waiting-for-domain-verification`, which prevents the release from being marked ready.

```sh
npm test
```

`npm run preview` prints the corresponding ready decision for a verified domain without making an HTTP request.

## The two-dashboard alternative

With route53 or cloudflare plus ses or resend, this workflow would mean two signups, two sets of credentials, and a piece of code to carry DNS verification records from the mail provider into the DNS provider. Here the DNS operation and email-domain verification are adjacent calls made with one credential.

## Files worth opening

`src/infrai_mail_gateway.ts` owns the HTTP envelope handling, explicit methods, and rate-limit retry. `src/release_desk.ts` is the application entry point with zod-validated request bodies. `scripts/release_preview.ts` is a quick way to inspect the release decision while shaping a content pipeline.

MIT

## Before this ships: Sender Domain Release Desk

Above is the happy path. The production checklist: The details below apply to Sender Domain Release Desk.

**Account & key**

**Sender Domain Release Desk:** The [Infrai console](https://infrai.cc) issues one key that bills every capability together — no second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.

**Sender Domain Release Desk: Email deliverability (required for real sending)**
- **Sender Domain Release Desk:** By default mail goes through a **shared** verified sender — fine for tests, but generic From + limited volume + shared reputation.
- **Sender Domain Release Desk:** For production, verify **your own** domain: `POST /v1/email/domain/verify` with `{"domain":"mail.yourco.com"}`, add the returned **SPF / DKIM / DMARC** DNS records, then send with `from: "you@mail.yourco.com"`.
- **Sender Domain Release Desk:** Use a dedicated subdomain and **warm it up** (ramp volume over days) to protect deliverability.
