/// <reference types="vite/client" />

// Globals the admin bundler injects into plugin extensions. A plugin cannot
// read the host's `import.meta.env.VITE_*` variables (they are rewritten to
// `PLUGIN_*`), so the backend URL comes from `__BACKEND_URL__`.
declare const __BASE__: string
declare const __BACKEND_URL__: string
declare const __STOREFRONT_URL__: string
