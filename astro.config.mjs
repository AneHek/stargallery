import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://anehek.github.io',
  base: '/Wiki/stargallery_geewonii',
  devToolbar: {
    enabled: false,
  },
  i18n: {
    locales: ['zh', 'en', 'ko'],
    defaultLocale: 'zh',
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: true,
    },
  },
  build: {
    format: 'directory',
  },
  trailingSlash: 'always',
});
