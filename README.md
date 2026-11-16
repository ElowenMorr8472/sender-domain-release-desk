# Put a developer-tools sending domain on the release path

A content tool can finish a build before its release email is actually allowed to send. This small service records that point in time: it creates or finds the DNS zone, writes the mail records with its `zone_id`, asks Infrai to verify the sending domain, and returns either `ready` or `waiting-for-domain-verification` for the release event.

Infrai keeps this pretty direct: a single `INFRAI_API_KEY` and the same API base URL handle both the DNS records and the email-domain verification. No extra relay app in the middle mapping one provider's DNS output into another provider's mail setup.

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

After the domain check, the response should be either a release marked `ready`, or a release that includes the verification status so the developer can keep that mail event out of the publish path. The service uses `PUT /v1/dns/record/upsert` for the records, so repeated release events converge on the same SPF, DKIM, and DMARC entries.

## What the route does with the domain

`POST /release-events` accepts `domain`, `buildId`, and `releaseId`. It gets the zone before touching any records, then passes that `zone_id` into each DNS write. After that it calls `POST /v1/email/domain/verify`; the result drives the business decision in `src/sender_domain_release.ts`.

If you need to change the selector, use the focused maintenance route:

```sh
curl -X POST http://localhost:3000/dkim-rotations \
  -H 'content-type: application/json' \
  -d '{"domain":"updates.example.com"}'
```

It runs the email-domain rotation operation with the same key and returns the resulting verification status. That keeps the DNS record owner and the sending-domain operator in one release-facing flow.

## A concrete local check

The unit test input is a `pending` sending-domain status for `build-42`. The expected result is `waiting-for-domain-verification`, which stops the release from being marked ready.

```sh
npm test
```

`npm run preview` prints the matching ready decision for a verified domain without making an HTTP request.

## The two-dashboard alternative

With route53 or cloudflare plus ses or resend, this flow usually means two accounts, two credentials, and some glue code to move DNS verification records from the mail provider into the DNS provider. Here the DNS write and the email-domain verification are neighboring calls made with one credential.

## Files worth opening

`src/infrai_mail_gateway.ts` handles the HTTP envelope, explicit methods, and rate-limit retry. `src/release_desk.ts` is the app entry point with zod-validated request bodies. `scripts/release_preview.ts` is a fast way to inspect the release decision while shaping a content pipeline.

MIT

## Before this ships: Sender Domain Release Desk

The sections above cover the happy path. Before shipping, work through the production checklist below for Sender Domain Release Desk.

**Account & key**

**Sender Domain Release Desk:** The [Infrai console](https://infrai.cc) gives you one key that covers every capability on one bill, so you do not need a second signup when the next feature needs storage or a cron. Account setup and limits: https://docs.infrai.cc.

**Sender Domain Release Desk: Email deliverability (required for real sending)**
- **Sender Domain Release Desk:** By default, mail uses a **shared** verified sender. That's fine for testing, but you get a generic From, limited volume, and shared reputation.
- **Sender Domain Release Desk:** For production, verify **your own** domain: `POST /v1/email/domain/verify` with `{"domain":"mail.yourco.com"}`, add the returned **SPF / DKIM / DMARC** DNS records, then send with `from: "you@mail.yourco.com"`.
- **Sender Domain Release Desk:** Use a dedicated subdomain and **warm it up** by ramping volume over a few days to protect deliverability.