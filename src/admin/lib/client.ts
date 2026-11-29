import Medusa from "@medusajs/js-sdk"

// The one SDK client of the Postal admin pages. It uses the dashboard session
// (AGENTS.md invariant 17), so every request carries the admin's own
// credentials, and the backend URL the dashboard itself was built with.
export const sdk = new Medusa({
  baseUrl: __BACKEND_URL__ || "/",
  debug: import.meta.env.DEV,
  auth: {
    type: "session",
  },
})
