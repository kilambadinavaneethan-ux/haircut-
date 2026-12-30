# Trimmly business email setup

No subscription, mailbox, address or sender is assumed active. This is a manual setup guide. Obtain separate approval before purchase, DNS edits, live sending and changes to Supabase Auth.

## Low-cost starting arrangement

Use one **Spacemail Pro** mailbox with five aliases if a single authorized person can monitor all of them. Check renewal price and availability in the Spaceship account before purchase. [Spaceship's alias guide](https://www.spaceship.com/en-GB/knowledgebase/setup-email-aliases-spacemail/) lists ten aliases per Pro mailbox. Aliases share the inbox and quota. They do not create separate logins. Use dedicated restricted inboxes for privacy or grievance correspondence if staff access differs. Never share a mailbox password between operators.

| Address              | Role           | Routing                                                         |
| -------------------- | -------------- | --------------------------------------------------------------- |
| support@trimmly.in   | Main mailbox   | Customer support                                                |
| hello@trimmly.in     | Alias          | General enquiries                                               |
| partners@trimmly.in  | Alias          | Salon partnerships                                              |
| privacy@trimmly.in   | Alias          | Privacy contact, subject to access review                       |
| grievance@trimmly.in | Alias          | Escalations, subject to officer approval                        |
| noreply@trimmly.in   | Reserved alias | Monitor unexpected replies. Verify automated sender separately. |

1. Follow [Spacemail setup](https://www.spaceship.com/en-GB/knowledgebase/setup-spacemail-email/) after approval. Associate the subscription with `trimmly.in`, create the support mailbox, set a unique password and secure the account with MFA where supported. Store recovery details privately.
2. In the Spacemail subscription's mailbox menu, choose **Set aliases** and add the approved aliases. Create inbox folders and recipient filters for triage. Record the operator and backup for each address.
3. Internal delivery via aliases is sufficient. If forwarding elsewhere is necessary, verify the destination and authorization, keep a local copy where appropriate and test loop prevention. Do not forward sensitive requests to personal accounts. Avoid enabling a competing mail routing service that would replace Spacemail MX records.

## DNS at Cloudflare

Complete the [domain inventory](TRIMMLY_DOMAIN_SETUP.md) before cutover. Cloudflare is the proposed authoritative DNS host. With custom nameservers, [Spacemail setup](https://www.spaceship.com/en-GB/knowledgebase/getting-started-with-spacemail/) requires manual DNS setup. Work in **Cloudflare → trimmly.in → DNS → Records**, copying the real type, host, priority and value from your active subscription and the [official third-party DNS instructions](https://www.spaceship.com/en-GB/knowledgebase/spacemail-dns-records-third-party-domain/). Check the fully qualified result to avoid doubling the domain suffix.

| Order | Record        | Action                                                                                                                                                                                                                                                                                                                                                                 |
| ----- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Ownership TXT | When requested, copy the exact tenant verification entry. Verify in Spaceship before proceeding.                                                                                                                                                                                                                                                                       |
| 2     | SPF TXT       | Inventory all current and planned senders. Maintain one SPF policy per sending domain. Merge approved mechanisms with the existing policy before changing traffic.                                                                                                                                                                                                     |
| 3     | DKIM          | Obtain the actual selector and complete public key from the subscription. With third-party DNS, check Advanced DNS → Inactive records for the Spacemail records. Follow the [DKIM instructions](https://www.spaceship.com/en-GB/knowledgebase/setup-dkim-record-spacemail/). Preserve distinct selectors for other providers. Never publish a private key.             |
| 4     | DMARC TXT     | Check for a policy at `_dmarc.trimmly.in`. Preserve stronger existing protection. For a new policy, arrange a monitored report address, begin with monitoring and review legitimate alignment before moving to quarantine or reject. Spacemail does not supply this policy. See [DMARC setup](https://www.spaceship.com/knowledgebase/set-up-dmarc-record-spacemail/). |
| 5     | MX            | After inbox testing and approval, install the complete provider MX set with its exact priorities. Retire former inbound routes only during a coordinated switch. Keep the previous inbox accessible until the transition is confirmed.                                                                                                                                 |

Keep mail hosts DNS-only. Check [Cloudflare email record guidance](https://developers.cloudflare.com/dns/manage-dns-records/how-to/email-records/). If sending from another provider too, verify that provider's return path and DKIM records separately. Never replace inbound MX simply to enable outbound Auth mail.

```powershell
Resolve-DnsName trimmly.in -Type MX
Resolve-DnsName trimmly.in -Type TXT
Resolve-DnsName _dmarc.trimmly.in -Type TXT
$dkimHost = Read-Host 'Exact DKIM selector hostname from the provider'
Resolve-DnsName $dkimHost -Type TXT
```

For a provider-specified CNAME use its supplied record type instead. Wait for public answers to match the control panel before completing verification.

## Delivery checks

Use controlled test accounts only. From an external inbox send a unique message to each address and verify its destination folder. Send replies from each supported alias and check the actual From address. Check an independent recipient's original headers for SPF, DKIM and DMARC results and alignment. Test forwarding, bounces, spam placement and monitored replies. Keep secrets, message bodies and personal details out of logs. If inbound delivery fails, compare authoritative records with the private inventory and restore the known-good MX configuration with approval.

## Supabase Auth and transactional mail

Use a dedicated transactional provider for authentication if permitted usage, quotas, bounce handling or sender controls require it. Confirm suitability and the [Spacemail limits](https://www.spaceship.com/knowledgebase/spacemail-email-limits/) before considering it for automated messages. A functioning alias alone does not authorize an SMTP sender.

1. Start in staging `xqkpasezsdcjezwojpbc` with a test provider or restricted recipient list. Preserve the current settings and templates privately. Verify the approved sender and domain at the SMTP provider. Generate separate scoped credentials for each environment.
2. Follow [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp). In the project's Auth email settings enable custom SMTP only after approval. Enter provider-supplied host, TLS-compatible port, username, password, verified From address and display name **Trimmly**. Keep credentials in the provider dashboard or approved secret manager. Never place them in Git, Pages variables or browser code. Review rate limits and abuse controls. Disable provider link rewriting for Auth messages.
3. Review [Auth templates](https://supabase.com/docs/guides/auth/auth-email-templates) and [Trimmly copy drafts](TRIMMLY_DRAFTS.md). Suggested subjects are **Verify your Trimmly email** and **Reset your Trimmly password**. Preserve working provider variables such as `{{ .ConfirmationURL }}` for link flows and the existing OTP placeholder in code flows. Preserve security warnings and verified sender details. Do not replace generated actions with a marketing homepage.
4. Verify [dashboard redirect settings](TRIMMLY_DASHBOARD_DEPLOYMENT.md) before testing. Test verification and recovery with controlled staging accounts, including expired and reused links. Confirm mobile links still work. Never log a token or email a real customer for a test.
5. Obtain separate production approval. If delivery breaks, restore the last working provider settings and templates, then check delivery again. Rotating a credential requires updating its matching environment.
6. Only after successful verification set the website's public support and grievance fields and verify their inbox owners. Review `ACTIVE_SUPPORT_EMAIL` in the shared brand configuration and saved admin preferences separately. The website enquiry database and Supabase Auth SMTP are independent. SMTP setup alone does not forward enquiry records.
