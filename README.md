# 2025 Portfolio

A modern, fast personal portfolio showcasing projects, writing, and photography.

- **Live Demo**: [https://benaguirre.dev](https://2025-portfolio-ivory-xi.vercel.app/)
- **Author**: Ben Aguirre

## Features

- **Projects**: Highlight selected work with clean cards and responsive layout
- **Blog**: Markdown-based posts from `content/blog` with frontmatter (`title`, `date`, `excerpt`)
- **Photography**: Cloudflare R2 backed gallery with public and private prefixes
- **Dark mode**: Theme toggle with system preference support
- **Responsive & accessible**: Built with semantic HTML and accessible UI primitives

## Tech Stack

- **Framework**: Next.js 15 (App Router, Server Components) + React 19
- **Styling**: Tailwind CSS 4, `@tailwindcss/typography`
- **UI Components**: shadcn/ui (Radix UI + `class-variance-authority`, `clsx`), `lucide-react`
- **State/Theme**: `next-themes`
- **Content**: Markdown via `gray-matter` and `react-markdown`
- **Data + Auth**: Supabase (`@supabase/ssr`, `@supabase/supabase-js`)
- **Photo Storage**: Cloudflare R2 via `@aws-sdk/client-s3`
- **Images**: Next.js Image, optional `sharp`
- **Utilities**: `date-fns`, `uuid`, `tailwind-merge`
- **Build & Lint**: Turbopack, ESLint (next/core-web-vitals)
- **Deployment**: Vercel

## Photo Storage (Cloudflare R2)

The gallery stores photo metadata and admin authentication in Supabase. Photo files live in two R2 buckets: one public, one private.

1. In Cloudflare R2, create two **Standard** buckets. Keep the private bucket's public access disabled.
2. Enable public access on the public bucket and use its `https://` URL as `R2_PUBLIC_URL`. The `r2.dev` URL works for initial setup, but Cloudflare rate limits it and recommends a custom domain for production. To connect one under **Settings → Public access → Custom Domains**, the domain must be managed by Cloudflare.
3. Under **R2 → Overview → API Tokens**, create an **Object Read & Write** token scoped to both buckets. Copy its Access Key ID and Secret Access Key.
4. Set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BUCKET_NAME`, `R2_PRIVATE_BUCKET_NAME`, and `R2_PUBLIC_URL` in `.env.local` and in the Vercel project's environment variables. Redeploy after changing `R2_PUBLIC_URL` so Next.js allows the new image host.
5. With `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set locally, run `npm run migrate:storage`. The script copies missing files from Supabase Storage and updates photo URLs. It can be rerun when the public domain changes.

Keep the old Supabase Storage files until the gallery has been checked after deployment.

## Project Structure

```
src/
  app/
    api/
      photos/route.ts           # Photos API (signed URLs for private when admin)
      recent-posts/route.ts     # Recent blog posts API
    ...
  components/                   # UI components (shadcn)
  lib/
    blog.ts                     # Markdown loading utilities
    supabase.ts                 # Supabase client + helpers
content/
  blog/                         # Markdown posts (.md)
```

## Blog Authoring

- Add `.md` files to `content/blog` using frontmatter:

  ```md
  ---
  title: My New Post
  date: 2025-09-01
  excerpt: A short summary for previews.
  ---

  Your markdown content here.
  ```

- Commit posts to the repo. If the directory is empty, Git won’t track it; a `.gitkeep` is included.
