import { renderToString, renderToStaticMarkup } from 'react-dom/server';
import { App } from './App';
import { routes, policies } from './routes';
import { BRAND_WEBSITE, BRAND_NAME } from '../../../packages/shared/src/constants/brand';

export const origin = BRAND_WEBSITE;
export const config = __SITE__;
export const paths = Object.keys(routes);
export const indexable = paths.filter(
  path => config.indexed && !policies[path] && path !== '/404' && path !== '/account'
);
export function render(path: string) {
  const [name, description] = routes[path];
  const title = name + ' | ' + BRAND_NAME;
  const url = origin + path;
  const graph = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    url: origin,
    name: BRAND_NAME,
    inLanguage: 'en-IN',
    publisher: {
      '@type': 'Organization',
      name: BRAND_NAME,
      url: origin,
      logo: origin + '/favicon.png'
    }
  };
  const head = renderToStaticMarkup(
    <>
      <title>{title}</title>
      <meta
        name="robots"
        content={indexable.includes(path) ? 'index,follow' : 'noindex,nofollow'}
      />
      <meta name="description" content={description} />
      {path !== '/404' && <link rel="canonical" href={url} />}
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:type" content="website" />
      <meta property="og:image" content={origin + '/images/hero.webp'} />
      <meta name="twitter:card" content="summary_large_image" />
      {path === '/' && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replaceAll('<', '\\u003c') }}
        />
      )}
    </>
  );
  return { head, body: renderToString(<App path={path} />) };
}
