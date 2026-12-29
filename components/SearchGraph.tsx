import { absolute, pages, type PublicPath } from '@/lib/search';

export default function SearchGraph({ path }: { path: PublicPath }) {
  const url = absolute(path);
  const [name, description] = pages[path];
  const website = absolute('/#website');
  const publisher = { '@type': 'Organization', name: 'Token Monitor', url: absolute('/') };
  const trail = [
    ['Token Monitor', '/'],
    ...(path.startsWith('/guides/') ? [['Guides', '/guides']] : []),
    [name, path],
  ];
  const graph =
    path === '/'
      ? [
          { '@type': 'WebSite', '@id': website, url, name: 'Token Monitor', publisher },
          {
            '@type': 'WebApplication',
            name: 'Token Monitor',
            url,
            description,
            operatingSystem: 'Web',
            applicationCategory: 'FinanceApplication',
            publisher,
            isPartOf: { '@id': website },
          },
        ]
      : [
          {
            '@type': path.startsWith('/guides/') ? 'Article' : 'WebPage',
            name,
            url,
            description,
            isPartOf: { '@id': website },
            publisher,
            ...(path.startsWith('/guides/')
              ? { headline: name, author: publisher, image: absolute('/social-card?v=portfolio-2') }
              : {}),
          },
          ...(path.startsWith('/guides')
            ? [
                {
                  '@type': 'BreadcrumbList',
                  itemListElement: trail.map(([label, href], i) => ({
                    '@type': 'ListItem',
                    position: i + 1,
                    name: label,
                    item: absolute(href),
                  })),
                },
              ]
            : []),
        ];
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(
          /</g,
          '\\u003c',
        ),
      }}
    />
  );
}
