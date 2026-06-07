# DUHS OPD Booking System - Vercel Deployment Checklist

This document details the exact environment keys that must be configured within your Vercel Project Dashboard settings to successfully deploy and run the **DUHS Automated OPD Booking System**.

---

## 🔑 Required Environment Variables

Configure these keys in the **Settings** ➡️ **Environment Variables** tab of your Vercel project:

| Category | Variable Name | Description | Recommended Value / Format |
| :--- | :--- | :--- | :--- |
| **Supabase (DB)** | `NEXT_PUBLIC_SUPABASE_URL` | The public endpoint of your Supabase database instance. | `https://[PROJECT-ID].supabase.co` |
| | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public anonymous key to enable frontend queries if bypass is needed. | Standard Supabase anon publishable key |
| | `SUPABASE_SERVICE_ROLE_KEY` | Administrative secret key for secure, server-side data insertion. | Standard Supabase service role key (Secret) |
| **Haq Security** | `PII_HASH_KEY` | Pepper key used to generate deterministic HMAC-SHA256 blind hashes. | Hex-encoded 64-character secret key |
| | `PII_ENCRYPTION_KEY` | Session-level encryption key for `pgcrypto` symmetric PII storage. | Hex-encoded 64-character secret key |
| | `API_AUTH_SECRET` | Security key for third-party automation/lenient boundary checking. | `DUHS_PROTOTYPE_SECRET_KEY` (or custom value) |
| **Retell AI** | `RETELL_API_KEY` | API secret key to connect securely to Retell voice calling servers. | `key_xxxxxxxxxxxxxxxxxxxxxxxxxxxx` (Secret) |
| | `NEXT_PUBLIC_RETELL_AGENT_ID` | Public Retell Voice Receptionist Agent ID for calling triggers. | `agent_xxxxxxxxxxxxxxxxxxxxxxxx` |

---

## 🔒 Security Best Practices for Vercel
1. **Never Expose Service Keys**: Ensure `SUPABASE_SERVICE_ROLE_KEY`, `PII_HASH_KEY`, `PII_ENCRYPTION_KEY`, and `RETELL_API_KEY` are **NOT** checked as `Automatically expose to Client-side` or starting with `NEXT_PUBLIC_`. Keep them strictly hidden as server-only context variables.
2. **Same Environment Configuration**: Apply these same keys to all target environments (Production, Preview, and Development) so that automatic Vercel PR previews replicate the database context correctly.
3. **Route Segments**: Our backend route endpoints are configured with `export const dynamic = 'force-dynamic';` ensuring Vercel deploys them as dynamic, highly responsive serverless/edge functions instead of statically generated build-time files.
