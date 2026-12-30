# Trimmly domain setup

**Runbook only.** The registrar stays at Spaceship. Cloudflare will host the DNS zone and three independent Pages projects. Nobody needs to transfer the domain or purchase shared hosting. Changing nameservers affects every service on the domain. Obtain the owner's approval for the DNS change, the Pages releases and any mail cutover separately. Nothing in this document changes DNS.

| Host                        | Intended result                                | Before switch                                       |
| --------------------------- | ---------------------------------------------- | --------------------------------------------------- |
| `trimmly.in`                | Public Pages site over HTTPS                   | Review the public build and policies                |
| `www.trimmly.in`            | Permanent redirect to the equivalent apex path | Verify both hosts' certificates                     |
| `owner.trimmly.in`          | Owner Pages project                            | Verify owner sessions and password recovery         |
| `admin.trimmly.in`          | Admin Pages project                            | Verify restricted sign-in, permissions and recovery |
| Mail and verification hosts | Spacemail and approved senders                 | Retain all existing mail until separately cleared   |

## 1. Record the current setup

1. Sign into Spaceship with an account authorized to manage the domain. Confirm renewal, account recovery and two-factor authentication. Store a recovery contact independent of this domain.
2. Open Advanced DNS and select `trimmly.in`. Save the current nameserver list. If the domain already uses someone else's nameservers, the actual zone records are at that DNS host. Export the zone there, or take private screenshots.
3. Record every host, type, value, priority, proxy state and TTL, including MX, SPF, DKIM selectors, DMARC, CAA, TXT verifications, SRV, wildcard entries and delegated subdomains. Record any forwarding and external services separately. Keep this inventory outside Git.
4. These optional Windows PowerShell checks read the publicly visible records. They cannot discover every subdomain. Missing answers need investigation against the provider console.

```powershell
$domain = 'trimmly.in'
foreach ($type in 'NS','A','AAAA','MX','TXT','DS') {
  Resolve-DnsName -Name $domain -Type $type -DnsOnly
}
foreach ($hostName in 'www','owner','admin') {
  Resolve-DnsName -Name "$hostName.$domain" -Type A -DnsOnly
}
Resolve-DnsName -Name "_dmarc.$domain" -Type TXT -DnsOnly
```

## 2. Prepare Cloudflare before changing anything at Spaceship

1. In the intended Cloudflare account, add the existing domain `trimmly.in` and select the Free plan if suitable. Choose full DNS setup. The domain is entered without a URL scheme or path.
2. Compare Cloudflare's scan against the full inventory. Manually restore omitted records. Keep existing targets until their replacements pass testing. Keep mail hosts and verification CNAMEs **DNS only**. Avoid proxying services without checking provider support.
3. Copy the exact pair of nameservers assigned to this zone. Do not copy nameservers from a tutorial or create replacement NS records at the apex yourself.
4. Check DNSSEC and registrar DS records. For a standard switch, follow [Cloudflare's full setup procedure](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/). If DNSSEC is enabled, coordinate removal of the old delegation's DS at the registrar and confirm it has cleared before switching. Keep the previous provider serving valid records throughout the transition. If DNSSEC cannot be interrupted, stop and arrange a supported signed migration.
5. If mail or any existing site would stop working, pause. Preserve old provider access and record the rollback owner and maintenance window.

## 3. Change nameservers after approval

In Spaceship, open **Advanced DNS → trimmly.in → Nameservers → Change → Custom nameservers**. Replace the old list with exactly the Cloudflare pair. Review all warnings about disconnected products before confirming. The [Spaceship nameserver guide](https://www.spaceship.com/knowledgebase/connect-domain-custom-nameservers/) explains these warnings.

Wait until the zone is Active in Cloudflare and public NS answers agree. Retest existing web and mail services from more than one network before changing other records. Once stable, use [Cloudflare DNSSEC](https://developers.cloudflare.com/dns/dnssec/) to generate the new signing information and publish the corresponding DS through Spaceship. Confirm successful validation. Never reuse the former DS with the new signer.

## 4. Connect Pages and HTTPS

1. Follow the [Pages guide](TRIMMLY_CLOUDFLARE_DEPLOYMENT.md) to validate each approved project independently.
2. Open that project's **Custom domains → Set up a custom domain**. Connect the apex and `www` to the public project, then connect Owner and Admin to their own projects. Use the DNS records proposed by Pages for the actual assigned projects. Adding only a CNAME without the Pages association can leave the site unreachable. See [Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/).
3. Stop at conflicting A, AAAA or CNAME records and identify the current service before approving any replacement. Keep MX, TXT and mail hosts intact. If certificate issuance stalls, check the project domain status, validation records and CAA restrictions with the existing certificate administrator.
4. Wait for active certificates and verify HTTPS on each exact hostname without bypassing browser warnings. Review **SSL/TLS → Edge Certificates → Always Use HTTPS**. This [zone-wide setting](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) affects other existing hosts too. Enable it only after all affected sites work over HTTPS. Otherwise use host-specific HTTPS rules. Defer HSTS preload until every relevant hostname has a tested HTTPS recovery plan.

## 5. Redirect www and verify

Use **Rules → Redirect Rules → Single Redirect** with the proxied `www` host. Limit the rule to this domain. With HTTPS enforced, use wildcard request URL `https://www.trimmly.in/*`, target `https://trimmly.in/${1}` and preserve the query string. Test with a temporary 302 first, then switch to 301 after approval. If HTTP requests are accepted, ensure a separate HTTP-to-HTTPS rule also catches them. See the [Cloudflare redirect example](https://developers.cloudflare.com/rules/url-forwarding/examples/redirect-www-to-root/).

```powershell
curl.exe -sSI 'https://www.trimmly.in/help?source=launch'
curl.exe -sSIL --max-redirs 5 'http://www.trimmly.in/help?source=launch'
foreach ($url in 'https://trimmly.in','https://owner.trimmly.in','https://admin.trimmly.in') {
  curl.exe -sSI $url
}
```

Confirm the first Location header is the apex with the same path and query. Check for loops, TLS errors and unexpected cross-dashboard redirects. Review the [email guide](TRIMMLY_BUSINESS_EMAIL_SETUP.md) before switching mail.

## Recovery

- If only the app release is faulty, roll back that Pages project. Do not migrate DNS again.
- If the new rule loops, disable that rule and retest. For a missing host or mail failure, restore the exact known-good record from the inventory at the authoritative provider.
- If the zone itself cannot be recovered, coordinate the previous nameservers, matching DNSSEC state and a still-live previous zone before reverting delegation. Resolver caches may continue to show mixed results. Monitor both providers until stable, then recheck login links and mail.
