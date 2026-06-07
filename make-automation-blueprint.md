# DUHS OPD Voice AI Integration: Make.com & n8n Automation Blueprint

This blueprint guides you on how to wire the Voice AI tool calls (`checkAvailability` and `bookAppointment`) to the secure Next.js API backend endpoints using **Make.com** or **n8n**.

---

## 🏗️ Architecture Overview

The automation platform (Make/n8n) acts as a secure dispatcher between your Voice AI Engine (e.g., Vapi, Retell, or custom LiveKit setups) and the Next.js API:

```
┌───────────┐      Tool Call Webhook       ┌──────────────┐     Secured HTTP POST      ┌────────────────┐
│ Voice AI  │ ───────────────────────────> │  Automation  │ ─────────────────────────> │  Next.js API   │
│ Assistant │ <─────────────────────────── │ (Make / n8n) │ <───────────────────────── │ (Anon/RLS/DB)  │
└───────────┘      JSON Tool Response      └──────────────┘      JSON Payload Response └────────────────┘
                                                                (Header: x-api-key)
```

---

## 🔌 1. n8n Implementation Guide

Follow these steps to construct your workflow in **n8n**:

### Step 1: Webhook Trigger (Inbound Call handler)
1. Add a **Webhook** node.
2. Set **HTTP Method** to `POST`.
3. Set **Path** to `duhs-opd-voice-webhook`.
4. Set **Response Mode** to `Using 'Respond to Webhook' Node` (critical to keep the voice agent waiting for the API response).

### Step 2: Switch Node (Determine Tool Action)
1. Connect the Webhook to a **Switch** (or Router) node.
2. Set the property to route on to the tool name sent by the Voice AI. 
   - *Example (Vapi format)*: `{{ $json.message.toolCalls[0].function.name }}`
3. Add two routing outputs:
   - Branch A: `checkAvailability`
   - Branch B: `bookAppointment`

### Step 3: HTTP Request Nodes (Secure API Middleman)
Configure an **HTTP Request** node on each branch:

* **Branch A (`checkAvailability`)**:
  * **Method**: `POST`
  * **URL**: `https://[YOUR_VERCEL_URL]/api/check-availability`
  * **Headers**:
    * `Content-Type`: `application/json`
    * `x-api-key`: `DUHS_PROTOTYPE_SECRET_KEY`
  * **Body (JSON)**:
    ```json
    {
      "specialty": "{{ $json.message.toolCalls[0].function.arguments.specialty }}",
      "desired_date": "{{ $json.message.toolCalls[0].function.arguments.desired_date }}",
      "desired_time": "{{ $json.message.toolCalls[0].function.arguments.desired_time }}"
    }
    ```

* **Branch B (`bookAppointment`)**:
  * **Method**: `POST`
  * **URL**: `https://[YOUR_VERCEL_URL]/api/book-appointment`
  * **Headers**:
    * `Content-Type`: `application/json`
    * `x-api-key`: `DUHS_PROTOTYPE_SECRET_KEY`
  * **Body (JSON)**:
    ```json
    {
      "doctor_id": "{{ $json.message.toolCalls[0].function.arguments.doctor_id }}",
      "date": "{{ $json.message.toolCalls[0].function.arguments.date }}",
      "time": "{{ $json.message.toolCalls[0].function.arguments.time }}",
      "phone_number": "{{ $json.message.toolCalls[0].function.arguments.phone_number }}",
      "cnic": "{{ $json.message.toolCalls[0].function.arguments.cnic }}"
    }
    ```

### Step 4: Respond to Webhook Node (Return Payload)
1. Add a **Respond to Webhook** node.
2. Connect both HTTP Request nodes to it.
3. Configure the response payload to match the schema expected by the Voice AI tool return.
   - *Example (Vapi format)*:
     * **Response Code**: `200`
     * **Response Body**:
       ```json
       {
         "results": [
           {
             "toolCallId": "{{ $('Webhook').item.json.message.toolCalls[0].id }}",
             "result": {{ JSON.stringify($json) }}
           }
         ]
       }
       ```

---

## ⚡ 2. Make.com (formerly Integromat) Implementation Guide

Follow these steps to construct your scenario in **Make.com**:

### Step 1: Webhook Module
1. Add a **Custom Webhook** module.
2. Generate a Webhook URL and paste it into your Voice AI tool configurations as the endpoint.

### Step 2: Router Module
1. Add a **Router** module to branch the execution.
2. Set filters on the branches based on the tool name field inside the webhook payload:
   - **Branch 1 filter**: `message.toolCalls[1].function.name` EQUAL TO `checkAvailability`
   - **Branch 2 filter**: `message.toolCalls[1].function.name` EQUAL TO `bookAppointment`

### Step 3: HTTP "Make a request" Modules
Configure the HTTP request modules to forward parameters securely:

* **Branch 1 (`checkAvailability` HTTP request)**:
  * **URL**: `https://[YOUR_VERCEL_URL]/api/check-availability`
  * **Method**: `POST`
  * **Headers**:
    * Name: `x-api-key` | Value: `DUHS_PROTOTYPE_SECRET_KEY`
  * **Body type**: `Raw`
  * **Content type**: `JSON (application/json)`
  * **Request content**:
    ```json
    {
      "specialty": "{{message.toolCalls[1].function.arguments.specialty}}",
      "desired_date": "{{message.toolCalls[1].function.arguments.desired_date}}",
      "desired_time": "{{message.toolCalls[1].function.arguments.desired_time}}"
    }
    ```

* **Branch 2 (`bookAppointment` HTTP request)**:
  * **URL**: `https://[YOUR_VERCEL_URL]/api/book-appointment`
  * **Method**: `POST`
  * **Headers**:
    * Name: `x-api-key` | Value: `DUHS_PROTOTYPE_SECRET_KEY`
  * **Body type**: `Raw`
  * **Content type**: `JSON (application/json)`
  * **Request content**:
    ```json
    {
      "doctor_id": "{{message.toolCalls[1].function.arguments.doctor_id}}",
      "date": "{{message.toolCalls[1].function.arguments.date}}",
      "time": "{{message.toolCalls[1].function.arguments.time}}",
      "phone_number": "{{message.toolCalls[1].function.arguments.phone_number}}",
      "cnic": "{{message.toolCalls[1].function.arguments.cnic}}"
    }
    ```

### Step 4: Webhook Response Module
1. Add a **Webhook Response** module to send the status back to the Voice AI engine.
2. Map the data returned from the HTTP request into the response body.
3. Ensure the HTTP status code returned is `200` to prevent the voice integration from dropping the call, even if the backend returned a validation error (convey the error in the JSON structure so the LLM can speak it).

---

## 🔒 3. Crucial Security Boundaries

> [!WARNING]
> **API Key Protection**: 
> - **DO NOT** save the `DUHS_PROTOTYPE_SECRET_KEY` in the Voice AI Agent's client-side configuration parameters. 
> - Keep the key configured strictly as a secret inside the n8n credentials vault or Make's header definitions. This prevents exposing your backend endpoints to offline scanner scripts or malicious frontend callers.

> [!TIP]
> **Error Code Handling**:
> The Next.js API returns standard HTTP status codes (`409` for double bookings, `400` for bad formatting, `429` for rate limits). Configure your HTTP Request modules to **not** fail the entire scenario on non-200 responses. This allows you to catch the JSON error message (e.g. `{"error":"This time slot is already booked"}`) and feed it back to the Voice LLM so it can converse about it with the caller.
