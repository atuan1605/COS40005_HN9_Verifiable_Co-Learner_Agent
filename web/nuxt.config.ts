import { fileURLToPath } from 'node:url'

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  modules: ['@nuxt/ui'],
  runtimeConfig: {
    supabaseSecretKey: '',
    // real is the OpenAI-compatible client. DeepSeek is that client with
    // base URL https://api.deepseek.com. A saved record on /admin replaces these.
    model: 'real',
    modelApiKey: '',
    modelBaseUrl: 'https://api.deepseek.com',
    modelName: 'deepseek-flash',
    adminEmails: 'owner@example.com',
    lecturerEmails: process.env.LECTURER_EMAILS ?? 'lecturer@example.com',
    // Shown on /help for technical problems. Blank shows no contact.
    ownerEmail: 'owner@example.com',
    // on unless set to off, false, or 0. A saved verify_shield_settings row replaces this.
    verifyShield: 'on',
    // on unless set to off, false, or 0. Turns Editor snapshot ingestion off for a rollback (ADR 0022).
    editorSnapshots: 'on',
    // on unless set to off, false, or 0. Off ignores students' Teacher check-ins switch (Spec 06).
    teacherCheckIns: 'on',
    agenticResearch: 'off',
    // Blank runs the local image. The deployed server names the Lambda function in Sydney.
    sandboxFunction: '',
    sandboxRegion: 'ap-southeast-2',
    sandboxImage: 'colearner-sandbox',
    // The Learning event queue and its dead-letter queue (ADR 0025). Blank means no queue, so the
    // Asynchronous Co-learner switch has nothing to send to and analysis stays in the turn.
    learningEventQueueUrl: '',
    learningEventDeadLetterQueueUrl: '',
    learningEventDeadLetterQueueArn: '',
    public: {
      supabaseUrl: '',
      supabasePublishableKey: '',
    },
  },
  css: ['~/assets/css/main.css'],
  // A security run streams for minutes. Vercel allows at most 300 seconds on
  // the Hobby plan, so the engine keeps its own shorter budget below this
  // ceiling and always closes the stream itself.
  // The committed Extra Materials are read by the server when it indexes them; on the deployed
  // host public/ is served by the CDN and is not on the function's disk.
  nitro: {
    serverAssets: [{ baseName: 'extra-materials', dir: fileURLToPath(new URL('./public/extra-materials', import.meta.url)) }],
    vercel: {
      functions: { maxDuration: 300 },
    },
  },
  // Route changes (sign-in, workspace, admin) crossfade through the View
  // Transitions API; app/plugins/layout-transition.client.ts covers the
  // Study and Mindmap switch, which stays on the same page. Nuxt 4.6 only
  // registers its plugin from this experimental flag.
  experimental: {
    viewTransition: true,
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      link: [{ rel: 'icon', type: 'image/jpeg', href: '/swb.jpg' }],
      meta: [
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content',
        },
      ],
    },
  },
  colorMode: {
    // Follow the system until the reader chooses a theme; the choice is then remembered.
    preference: 'system',
    fallback: 'light',
    // A key of its own. The old `colearner-color-mode` holds a forced 'light' nobody chose.
    storageKey: 'colearner-theme',
  },
  vite: {
    optimizeDeps: {
      include: [
        '@codemirror/lang-python',
        '@codemirror/language',
        '@codemirror/state',
        '@lezer/highlight',
        'codemirror',
      ],
      exclude: ['pyodide'],
    },
    worker: {
      format: 'es',
    },
  },
})
