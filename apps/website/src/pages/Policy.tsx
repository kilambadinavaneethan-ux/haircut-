import { useEffect, useState } from 'react';
import type { LegalDocType } from '../../../../packages/shared/src/utils/compliance';
import { policies, routes } from '../routes';

type Policy = {
  doc_type: LegalDocType;
  title_en: string;
  summary_en: string;
  body_en: string;
  version: string;
  effective_at: string;
  published_at: string;
  status: string;
  is_legal_reviewed: boolean;
};
export function isPublic(value: unknown, type: LegalDocType, now = Date.now()): value is Policy {
  const p = value as Policy;
  return (
    !!p &&
    p.doc_type === type &&
    p.status === 'published' &&
    p.is_legal_reviewed === true &&
    [p.title_en, p.body_en, p.version, p.effective_at, p.published_at].every(
      x => typeof x === 'string' && x.trim()
    ) &&
    typeof p.summary_en === 'string' &&
    Date.parse(p.effective_at) <= now &&
    Date.parse(p.published_at) <= now
  );
}
export async function loadPolicy(type: LegalDocType, signal: AbortSignal) {
  const { url, key } = __SITE__;
  if (!url || !key) return null;
  const response = await fetch(url + '/rest/v1/rpc/website_published_policy', {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_doc_type: type }),
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error'
  });
  if (!response.ok) throw Error('Unavailable');
  const data: unknown = await response.json();
  return isPublic(data, type) ? data : null;
}
declare const __LOCAL_POLICY_DRAFTS__: Partial<
  Record<LegalDocType, { notice: string; body: string }>
>;

export function PolicyPage({ type }: { type: LegalDocType }) {
  if (import.meta.env.DEV && typeof __LOCAL_POLICY_DRAFTS__ !== 'undefined') {
    const draft = __LOCAL_POLICY_DRAFTS__[type];
    if (draft)
      return (
        <article className="wrap narrow section draft-review">
          <p className="offline">{draft.notice}</p>
          <nav aria-label="Review other drafts">
            {Object.entries(policies).map(([path, other]) =>
              other !== type && __LOCAL_POLICY_DRAFTS__[other] ? (
                <a key={path} href={path} className="under">
                  {routes[path][0]}
                </a>
              ) : null
            )}
          </nav>
          {draft.body.split('\n\n').map((block, index) => {
            if (block.startsWith('## ')) return <h2 key={index}>{block.slice(3)}</h2>;
            if (block.startsWith('- '))
              return (
                <ul key={index}>
                  {block.split('\n').map((item, i) => (
                    <li key={i}>{item.slice(2)}</li>
                  ))}
                </ul>
              );
            return <p key={index}>{block}</p>;
          })}
        </article>
      );
  }
  return <PublishedPolicy key={type} type={type} />;
}

function PublishedPolicy({ type }: { type: LegalDocType }) {
  const [data, setData] = useState<Policy | null>(null);
  const [state, setState] = useState(
    'This document is currently unavailable. Please contact us if you need a copy.'
  );
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!__SITE__.url || !__SITE__.key) return;
    const c = new AbortController();
    setState('Checking for the published version…');
    const timeout = setTimeout(() => c.abort(), 10000);
    let mounted = true;
    loadPolicy(type, c.signal)
      .then(result => {
        if (mounted) {
          setData(result);
          setState('No published document is currently available.');
        }
      })
      .catch(() => {
        if (mounted) setState('We could not retrieve this document.');
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      mounted = false;
      c.abort();
      clearTimeout(timeout);
    };
  }, [type, retry]);
  return (
    <article className="wrap narrow section">
      {data ? (
        <>
          <h2>{data.title_en}</h2>
          <p>
            Version {data.version} · Effective{' '}
            {new Date(data.effective_at).toLocaleDateString('en-IN', {
              dateStyle: 'long',
              timeZone: 'Asia/Kolkata'
            })}
          </p>
          <p>{data.summary_en}</p>
          <p className="policy">{data.body_en}</p>
        </>
      ) : (
        <>
          <p role="status">{state}</p>
          {__SITE__.key && (
            <button className="btn" onClick={() => setRetry(retry + 1)}>
              Check again
            </button>
          )}
        </>
      )}
      <p>
        <a className="under" href="/contact">
          Contact support →
        </a>
      </p>
    </article>
  );
}
