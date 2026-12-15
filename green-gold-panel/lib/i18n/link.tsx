'use client';

import NextLink from 'next/link';
import { forwardRef, type ComponentProps } from 'react';
import { localizePath } from './locale';
import { useLocale } from './client';

type Props = ComponentProps<typeof NextLink>;

/** `next/link` ile aynı; uygulama içi adresleri geçerli dile göre öneklendirir. */
const Link = forwardRef<HTMLAnchorElement, Props>(function LocaleLink({ href, ...rest }, ref) {
  const locale = useLocale();
  const target = typeof href === 'string' ? localizePath(href, locale) : href;
  return <NextLink ref={ref} href={target} {...rest} />;
});

export default Link;
