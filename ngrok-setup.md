# Exposing Next.js Backend via ngrok (Local Development Bridge)

This guide explains how to expose your local Next.js development server to the internet using **ngrok** so that Retell AI (or Make.com/n8n) can securely hit your local endpoints (`/api/check-availability` and `/api/book-appointment`) during active voice sessions.

---

## ⚡ Step-by-Step Tunnel Setup

### Step 1: Run the Next.js Server
Start the development server locally on your machine:
```bash
# In your project root (c:\dow_ai)
npm run dev
```
By default, the server runs at `http://localhost:3000`. (If port 3000 is taken, it will start on `http://localhost:3001`).

### Step 2: Establish the HTTP Tunnel
In a new terminal window, execute ngrok without installing it globally using `npx`:
```bash
# If your Next.js server is on port 3000:
npx ngrok http 3000

# If your Next.js server is on port 3001:
npx ngrok http 3001
```
Ngrok will spin up a secure, public tunnel and display a terminal dashboard. Look for the **Forwarding** address (it will look like `https://[SUBDOMAIN].ngrok-free.app`).

---

## 🎙️ Step 3: Wire Webhooks in Retell AI Dashboard

To link Retell's Custom Functions to your local server:

1. Open your [Retell AI Developer Dashboard](https://dashboard.retellai.com).
2. Navigate to your **Agents** section and select your DUHS Automated OPD Agent.
3. Locate the **Custom Tools / Functions** definition section.
4. Update the endpoint URLs for your tools:
   * **`checkAvailability` tool**:
     * Set Webhook URL to: `https://[YOUR_NGROK_SUBDOMAIN].ngrok-free.app/api/check-availability`
   * **`bookAppointment` tool**:
     * Set Webhook URL to: `https://[YOUR_NGROK_SUBDOMAIN].ngrok-free.app/api/book-appointment`
5. Configure Custom Headers:
   * Retell AI allows adding custom request headers for webhook calls. Add the following:
     * **Header Name**: `x-api-key`
     * **Header Value**: `DUHS_PROTOTYPE_SECRET_KEY`

---

## 🔒 Step 4: Haq Standard Security Note
Using ngrok tunnels keeps your local machine behind a secure, encrypted HTTPS link. To maintain the **Zero-Trust Boundary**:
* **Header Authorization**: Ensure the `x-api-key` header matches `API_AUTH_SECRET` in your `.env.local` to block anonymous public requests discovering your ngrok tunnel URL.
* **Inspect Traffic**: You can open `http://127.0.0.1:4040` in your local web browser to inspect the raw request and response HTTP payloads entering your machine from Retell AI. This helps you monitor how your phone/CNIC hashes are created and that no raw PII appears in the public URL.
