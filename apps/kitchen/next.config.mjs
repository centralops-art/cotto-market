/** Kitchen dashboard for vendors (HANDOFF §59). Served at
 * cottomarket.com/kitchen: the marketing site (Vercel project cotto-web)
 * rewrites /kitchen/* to this app's own Vercel project, so every route and
 * asset lives under the /kitchen base path.
 *
 * All data access happens in the browser with the anon key and the vendor's
 * own sign-in, so the database rules (RLS, column grants) the app relies on
 * apply here unchanged. No service-role key, no server-side Supabase calls. */
/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: "/kitchen",
  async headers() {
    return [
      {
        // Not linked from the site and kept out of search engines. This is
        // not access control: sign-in and RLS are.
        source: "/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
