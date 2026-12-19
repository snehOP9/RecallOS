> Historical record from before the audit branch. For current behavior and release gates, see the [QA report](QA_REPORT.md), [runtime settings](ENVIRONMENT.md) and [open checks](KNOWN_LIMITATIONS.md).

# Threat register • local scope

Use on a trusted host. Accounts and unencrypted local data are accessible to the machine operator. No external review. Evidence refers to [the final run](test-reports/2026-12-18-final.txt).

| Threat and actor | Control | Evidence or gap |
|---|---|---|
| Other account guesses document, chat, task or memory IDs | Session joins owner and space. Restricted role and RLS on items. UUID validation. | ISO subset and SHR. No client SQL access. No member roles. |
| Anonymous caller submits changes, reuses session or fixes cookie | Loopback Host, exact Origin and JSON checks, HttpOnly Strict cookie, fresh random token with stored hash, expiry and logout | AUT. HTTP only. Other local services and malware are outside this boundary. |
| Malicious document injects markup or model commands | Escaped interpolation, text-only guest response, CSP, no model tools or raw HTML | E2E-02 and INJ. Poisoned claims may still rank first. Inspect evidence. |
| Web author redirects to an internal address | Resolve all addresses, reject special networks, pin destination per hop and cap response time and bytes | SSRF mocked transport. No external firewall verification. |
| File author exhausts resources or delivers malware | File type and size checks, archive limits, worker deadline and heap cap, originals discarded | UPL and ING subset. No malware scanner. Worker is not an OS sandbox. Native allocations and input parsing can exhaust resources. |
| Share enumeration or token theft | Random 256-bit opaque bearer token stored by hash, collection scope, revoke, expiry, no referrer | SHR and E2E-06. Browser history and copied text may persist. |
| Curious operator reads logs, backups or tokens | No application request-body logging. No provider keys. Passwords salted with scrypt. | No complete log scan, encryption at rest, session rotation or MFA. Protect exports and disk. |
| Anonymous abuse or cost | Body and request caps, no paid APIs | RATE subset. Global limiter permits local denial of service. |

Privileged code includes schema bootstrap, session and guest lookups. A compromised server can bypass policies. Never grant a client direct SQL access or let it set app.space. No claim of tenant isolation beyond tested cases. Before any remote use review RLS, cookie transport, host validation, parser isolation, disposal, auditing and access controls again.

## Hosted checks, 2026-12-18

The Vercel deployment uses HTTPS, Secure session cookies, an exact allowed host and origin, and a Neon-backed per-address and per-account minute limit. The test-reports/2026-12-18-hosted-isolation.txt run checked two temporary accounts, rejected cross-account item deletion and retrieval, checked CSRF and cookie flags, and tested a collection link and revocation. It does not establish complete tenant isolation or protection against all abuse. Hosted users and operators must review data and privacy requirements. The service has no email verification, password recovery, MFA, malware scanner or independent security assessment. The full workspace is returned to the signed-in client. A compromised server or database owner can bypass RLS.
