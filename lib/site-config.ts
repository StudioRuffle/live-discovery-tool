// The public address of the deployed app, for the few places that need an
// absolute URL without a request to derive it from (static Open Graph
// metadata, the shareable attendee / presenter links baked into page
// metadata). Change it here if the Netlify site is ever renamed or moved to
// a custom domain. Runtime code that has a request should prefer
// getSiteUrl() (lib/site-url.ts), and client code window.location.origin.
export const SITE_URL = "https://studio-ruffle-discovery.netlify.app";
