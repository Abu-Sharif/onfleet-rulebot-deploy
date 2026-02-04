## Onfleet Rules Engine – Project Overview

This project is a **rules engine for delivery routing**. It lets an operations user describe rules in plain English (for example, “send expensive orders to DoorDash”) and turns those into **JSONLogic rules** that can be evaluated by your systems.

The project has two main parts:

- **Backend (Node + Express + MongoDB)**: Stores organizations, conversations, and rules; connects to OpenAI to turn conversations into structured rules; validates and evaluates rules.
- **Frontend (React + Vite)**: A simple UI where a user chats with “Rulebot” to design rules and preview them before saving.

Everything below is written to be **easy to follow**, focusing on both **what** each part does and **why** it exists.

---

## Quickstart (Very Short Version)

### 1. Install

```bash
cd onfleet-comp-final-project
npm install          # backend deps
cd client && npm install && cd ..   # frontend deps
```

### 2. Configure

Create a `.env` in the project root (same folder as `package.json`):

```bash
MONGODB_URI=mongodb://localhost:27017/onfleet-rules
PORT=3001
AIMLAPI=your_api_key_here      # or OPENAI_API_KEY
OPENAI_BASE_URL=https://api.aimlapi.com/v1   # optional; for AIML API or other providers
OPENAI_MODEL=gpt-4o-mini
OPENAI_TEMPERATURE=0.7
```

You also need MongoDB running locally or via Docker (see “Installation & Setup” for details).

### 3. Run

In one terminal (backend):

```bash
cd onfleet-comp-final-project
npm run dev
```

In another terminal (frontend):

```bash
cd onfleet-comp-final-project/client
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`) in your browser.

### 4. Use

1. Enter an **Organization ID** (you can use the default shown).
2. Click **“Start conversation”**.
3. Chat with Rulebot about what rule you want (e.g. “Route expensive orders to DoorDash”).
4. Click **“Preview rule”** to see what the system thinks the rule is and how it behaves on sample data.
5. If it looks good, confirm/save the rule so it’s stored for that org.

For a deeper explanation of **how it works**, **why it’s designed this way**, and each file’s role, read the sections below.

---

## Architecture (High‑Level)

### 1. **Backend**

- **Entry point**: `src/index.ts`
  - **What**: Loads environment variables, connects to MongoDB, and starts the HTTP server.
  - **Why**: Central place to bootstrap the app so the rest of the code can assume the DB and server are ready.

- **HTTP app**: `src/app.ts`
  - **What**: Configures the Express application (JSON parsing, routes, `/health` endpoint).
  - **Why**: Keeps HTTP setup separate from process startup, which makes it easier to test or reuse the app.

- **Database connection**: `src/db/connect.ts`
  - **What**:
    - `connectMongo()` – connects to MongoDB using `MONGODB_URI`.
    - `isMongoConnected()` – checks whether Mongoose is connected.
  - **Why**: Centralizes DB connection logic so it can be reused in the server and health checks.

- **Data models**: `src/models/`
  - `Organization.ts` – organization entity.
  - `Conversation.ts` – conversation between user and Rulebot (stores messages and current rule draft).
  - `Rule.ts` – persisted JSONLogic rules (type, condition, action, org, enabled flag, timestamps).
  - `index.ts` – convenience exports.
  - **Why**: MongoDB/Mongoose schemas define how we store and query data consistently.

- **Schema & validation**: `src/schema/`
  - `validation.ts` – all **Zod** schemas for:
    - HTTP request bodies (create conversation, send message, create rule, evaluate rule, etc.).
    - Strongly typed rule structures.
  - `ruleDataElements.ts` – describes **which data fields a rule is allowed to use**, e.g.:
    - `order.order_value`
    - `provider_quotes[].fee`
  - `index.ts` – re-exports types and helper functions.
  - **Why**:
    - Zod gives **runtime validation** of incoming requests and AI outputs.
    - `ruleDataElements` is the **source of truth** for data paths, preventing AI from referencing invalid fields.

- **Services**: `src/services/`
  - `chat.ts`
    - **What**: Wraps **OpenAI Chat** to talk as “Rulebot”.
    - Adds a **system prompt** that:
      - Explains available fields.
      - Enforces money in cents.
      - Forces the AI to ask clarifying questions.
    - `getChatResponse(messages)`:
      - Builds system + conversation messages.
      - Calls OpenAI with a configurable model and temperature.
      - Returns the assistant’s reply as plain text.
    - **Why**: Centralized, typed wrapper so routes don’t need to know OpenAI details.

  - `ruleExtract.ts`
    - **What**: Asks OpenAI to **extract a structured rule** from a conversation.
      - Sends a strict JSON-only instruction (no markdown, no extra text).
      - Parses the response (with support for code fences).
      - Validates it using Zod.
      - Converts the structured rule into JSONLogic using `ruleConverter.ts`.
    - **Returns** either:
      - `{ ok: true, rule: { ruleType, condition, action, name, description? } }`
      - or `{ ok: false, error: string }`
    - **Why**: This isolates all “turn natural language into JSONLogic” logic, and defends against malformed AI output.

  - `ruleConverter.ts`
    - **What**: Translates a structured rule (fields/operators/values) into actual JSONLogic objects.
    - **Why**: Separates “data model” (human-friendly structure) from “execution model” (JSONLogic), making it easier to change either side independently.

  - `ruleEngine.ts`
    - **Key functions**:
      - `validateRule(condition, ruleType)`: ensures JSONLogic only uses allowed field paths (including array index normalization like `provider_quotes[0].fee` → `provider_quotes[].fee`).
      - `explainRule(condition)`: converts JSONLogic into a readable English explanation.
      - `testRuleOnSampleData(condition, ruleType)`: builds sample contexts and applies the rule, returning what would happen for each example.
      - `evaluateRule(condition, context)`: applies JSONLogic to a **real** context.
    - **Why**:
      - `validateRule` prevents rules that reference unsupported fields.
      - `explainRule` gives users confidence in what a rule actually does.
      - `testRuleOnSampleData` shows “before you go live, here’s how this behaves.”

- **Routes (HTTP API)**: `src/routes/`
  - `conversations.ts`
    - `POST /api/conversations`
      - **What**: Starts a new conversation for an org.
      - **Why**: Each org can work on its own rule drafts.
    - `POST /api/conversations/:id/messages`
      - **What**: Adds a user message, calls `getChatResponse`, appends the assistant message.
      - **Why**: Implements the conversational loop with Rulebot.
    - `GET /api/conversations/:id`
      - **What**: Retrieves a conversation and its messages.
    - `POST /api/conversations/:id/generate-rule`
      - **What**:
        1. Uses `ruleExtract` to try to extract a rule from the conversation.
        2. Validates that rule via `ruleEngine.validateRule`.
        3. Returns:
           - Whether it’s valid,
           - Any errors,
           - Human explanation,
           - Sample evaluation results,
           - Proposed rule metadata (type, condition, action, name, description).
      - **Why**: Gives the UI a **preview** of what would be saved as a rule.

  - `rules.ts`
    - `POST /api/rules/preview`
      - **What**: Validates a proposed rule and returns explanation + sample evaluations.
      - **Why**: Let clients simulate a rule without saving it.
    - `POST /api/rules`
      - **What**: Validates and **saves** a rule to MongoDB for an org.
    - `GET /api/rules`
      - **What**: Lists rules for an org, optionally filtered by `enabled` flag.
    - `GET /api/rules/:id`
      - **What**: Fetches a single rule.
    - `PATCH /api/rules/:id`
      - **What**: Partially updates a rule (and re-validates if the condition is changed).
    - `DELETE /api/rules/:id`
      - **What**: Deletes a rule.
    - `POST /api/rules/evaluate`
      - **What**:
        - Given `orgId`, `ruleType`, and a **context object**, finds the **first enabled rule** that matches.
        - Returns:
          - The JSONLogic result,
          - The matched rule’s `id` and `name`,
          - A human explanation (`reason`),
          - And for:
            - `provider_selection`: `selectedProvider`
            - `quote_evaluation`: `selectedQuote`
      - **Why**: This is the runtime evaluation entrypoint you would call from your delivery system.

---

### 2. **Frontend (client)**

- Located in `client/` and built with **React + Vite**.
- Main pieces:
  - `client/src/api.ts`
    - **What**: Small wrapper around `fetch` for all backend endpoints:
      - Create conversation, send message, generate rule, create rule, fetch rules, delete rule.
    - **Why**: Keeps HTTP details (URLs, request/response shapes) out of the UI components.
  - `client/src/App.tsx`
    - **What**: Main UI:
      - Select / view org ID.
      - Start a conversation.
      - Chat with Rulebot.
      - Preview a rule (text explanation + sample results).
      - Confirm and save rules.
      - List and delete rules.
    - **Why**: Provides a **non-technical** interface for ops users to define rules without writing JSONLogic themselves.

---

## Data Flow (End‑to‑End)

### 1. Designing a rule

1. **User opens the frontend** and enters an org ID (or uses default).
2. Frontend calls `POST /api/conversations` → creates a conversation in MongoDB.
3. User types natural language messages (e.g. “Route expensive orders to DoorDash”).
4. Each message:
   - Is sent to `POST /api/conversations/:id/messages`.
   - Backend:
     - Stores the user message in the conversation.
     - Calls `getChatResponse` → OpenAI.
     - Appends the assistant’s reply to the conversation.
   - Frontend shows the updated conversation thread.

### 2. Generating a rule from a conversation

1. User clicks **“Preview rule”**.
2. Frontend calls `POST /api/conversations/:id/generate-rule`.
3. Backend:
   - Calls `extractRuleFromMessages` (OpenAI → structured rule).
   - Validates the resulting rule with `validateRule`.
   - Explains it with `explainRule`.
   - Runs `testRuleOnSampleData` to produce sample outcomes.
4. Frontend displays:
   - Name + explanation,
   - Any errors,
   - Sample results (e.g. “Order value $200 → doordash”).

### 3. Saving a rule

1. If the preview looks correct, frontend calls `POST /api/rules`.
2. Backend:
   - Validates again with `validateRule` (defense‑in‑depth).
   - Stores the rule document in MongoDB.
3. Frontend refreshes the list of rules for that org.

### 4. Evaluating rules at runtime

1. Your delivery system sends a request to `POST /api/rules/evaluate` with:
   - `orgId`
   - `ruleType`
   - `context` (the real data for an order / quote).
2. Backend:
   - Loads enabled rules for that org + type.
   - In order of creation, applies `evaluateRule` to each rule’s condition.
   - The **first truthy result wins**.
3. Response includes:
   - The winning result,
   - The matched rule’s metadata,
   - A human-readable explanation for logs / debugging.

---

## Installation & Setup

### 1. Prerequisites

- **Node.js**: v18+ (v20 recommended).
- **npm**: comes with Node.
- **MongoDB**: local instance or a connection string (Atlas, etc.).
- **OpenAI‑compatible API key**:
  - Either a direct OpenAI key, or another provider that mimics the OpenAI API (with `OPENAI_BASE_URL`).

---

### 2. Clone and install dependencies

```bash
git clone <your-repo-url>
cd onfleet-comp-final-project

# Install backend dependencies
npm install

# Install frontend dependencies
cd client
npm install
cd ..
```

---

### 3. Environment variables

Create a `.env` file in the project root (same directory as `package.json`).

**Minimum recommended variables:**

```bash
# MongoDB connection
MONGODB_URI=mongodb://localhost:27017/onfleet-rules

# HTTP port for backend
PORT=3001

# OpenAI or compatible API
# Use one of these for auth:
AIMLAPI=your_api_key_here          # preferred in this code
# or
# OPENAI_API_KEY=your_api_key_here

# Optional: custom base URL (for non-OpenAI providers)
# e.g. https://api.aimlapi.com/v1
OPENAI_BASE_URL=https://api.aimlapi.com/v1

# Model + generation behavior
OPENAI_MODEL=gpt-4o-mini
OPENAI_TEMPERATURE=0.7
```

**What and why:**

- **`MONGODB_URI`**
  - What: Where the backend connects to MongoDB.
  - Why: All conversations and rules are stored there.
- **`PORT`**
  - What: Port for the Express server.
  - Why: Frontend and external systems need to know where to reach the API.
- **`AIMLAPI` / `OPENAI_API_KEY`**
  - What: API key for the chat/completion service.
  - Why: Required to call the model that powers Rulebot and rule extraction.
- **`OPENAI_BASE_URL`**
  - What: Overrides the default OpenAI URL.
  - Why: Lets you use a compatible provider if needed.
- **`OPENAI_MODEL` + `OPENAI_TEMPERATURE`**
  - What: Controls which model to use and how “creative” it is.
  - Why: Lets you tune cost/quality and determinism of the assistant.

---

## How to Run the Project

### 1. Start MongoDB

If you have MongoDB locally:

```bash
mongod
```

Or using Docker:

```bash
docker run -d --name mongo-rules \
  -p 27017:27017 \
  mongo:7
```

Make sure `MONGODB_URI` in your `.env` matches where Mongo is running.

---

### 2. Run the backend

From the project root:

```bash
cd /Users/rohitthimaya/onfleet-comp-final-project   # or your clone path

npm run dev
```

This:

- Loads `.env`.
- Connects to MongoDB.
- Starts the server (by default at `http://localhost:3001`).

You can verify it with:

```bash
curl http://localhost:3001/health
```

You should see a JSON response like:

```json
{
  "status": "ok",
  "service": "onfleet-rules-engine",
  "db": "connected"
}
```

---

### 3. Run the frontend (Rulebot UI)

From the project root:

```bash
cd client
npm run dev
```

Vite will print a URL, typically:

```text
http://localhost:5173/
```

Open that in your browser.

By default the frontend expects the backend at `http://localhost:3001`. If your backend runs elsewhere, you can adjust the base API URL in `client/src/api.ts`.

---

## Using the App – Step by Step

### 1. Start a conversation

- Open the frontend.
- Enter an **Organization ID** (any valid MongoDB ObjectId string is fine; the default is `000000000000000000000001`).
- Click **“Start conversation”**.
- Behind the scenes:
  - `POST /api/conversations` creates a `Conversation` document tied to that org.

### 2. Describe your rule in plain English

- Type something like:
  - “Route expensive orders to DoorDash”
  - “Send cheap orders to Uber”
  - “For California addresses use DoorDash”
- Rulebot will ask clarifying questions:
  - “What dollar amount counts as expensive?”
  - “What should we do for orders under that amount?”
- Why: The assistant is guided to always ask for missing pieces instead of guessing.

### 3. Preview the rule

- Click **“Preview rule”**.
- The backend:
  - Generates a structured rule with OpenAI.
  - Validates it against allowed fields.
  - Creates a natural-language explanation.
  - Simulates several sample orders/contexts.
- The UI shows:
  - Rule name.
  - Explanation (in English).
  - Sample results (e.g. “Order value $200 → doordash”).
  - Any validation errors if the rule is invalid.

### 4. Save the rule

- If the preview looks correct:
  - Click **“Confirm & save rule”** (or similar action in the UI).
  - Frontend sends the rule to `POST /api/rules`.
  - Backend stores it in MongoDB under that org.
- The list of rules refreshes on the right side.

### 5. Manage rules

- You can:
  - View rules for the current org.
  - Delete a rule (using the UI, which calls `DELETE /api/rules/:id`).
  - In future, you could extend the UI to toggle `enabled` or edit rules.

---

## Key Design Decisions (The “Whys”)

- **JSONLogic as rule format**
  - Why: It’s a **declarative, JSON‑based mini language** that is:
    - Easy to evaluate in many languages.
    - Easy to store in MongoDB.
    - Good fit for AI-generated output (pure JSON).

- **Schema‑driven allowed fields**
  - Why: Prevents rules from using random or incorrect fields that don’t exist in your data.
  - The assistant sees a **schema snippet** in its system prompt and must only use those paths.

- **Two‑step AI process**
  - Step 1: Conversational assistant (`chat.ts`) helps the user refine the requirement.
  - Step 2: Structured extraction (`ruleExtract.ts`) turns the conversation into a strict JSON payload.
  - Why: Conversations are messy; extraction forces a **clean, validated representation**.

- **Validation and explanation before saving**
  - Why:
    - Avoids invalid or dangerous rules being saved.
    - Provides transparency to operations teams (“This is exactly what the rule does.”).

- **Evaluation endpoint (`/api/rules/evaluate`)**
  - Why: Gives you a **single runtime entrypoint** you can call from other services to make routing decisions.
  - You pass a context; it returns the chosen provider / quote and a human explanation.

---

## Extending the System

Some ideas for future improvements:

- **Add authentication / authorization**
  - So only authorized users can manage rules for a given org.

- **Add versioning for rules**
  - Keep history of rule edits and allow rollbacks.

- **Add test harness UI**
  - Let users paste in a sample context and see how existing rules behave.

- **Add automated tests**
  - Jest or similar to cover `ruleEngine`, `ruleExtract`, and routes.

---

## Summary

- The **backend** handles:
  - Conversations with Rulebot,
  - Turning natural language into validated JSONLogic rules,
  - Storing and evaluating rules.
- The **frontend** gives a **simple chat interface** so non‑technical users can define rules.
- The design is **schema‑driven**, **validated**, and focused on **explainability**, so operations teams can trust the rules that are being created.

