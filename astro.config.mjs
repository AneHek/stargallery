import { defineConfig } from 'astro/config';

export default defineConfig({
  output: 'static',
  site: 'https://example.com',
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
