# FlowForge — AI Agent Workflow Builder Architecture

FlowForge is a production-grade, multi-tenant AI Workflow Automation Platform (mini n8n / Zapier) designed specifically for chaining AI agent steps. Built with **nhost** (PostgreSQL + Hasura GraphQL + Auth + Serverless Functions), **Next.js 16**, and **Groq LLM (Llama 3)**.

---

## 🌟 Key Features

- **6 Modular Step Types**:
  - `llm_call`: Connects directly to Groq's Llama 3 API for high-speed AI analysis and text generation.
  - `http_request`: Generic HTTP call to external webhooks and REST APIs.
  - `db_write`: Writes execution records and payloads into database tables (`watched_events`).
  - `notify`: Triggers webhooks, Slack, or email notifications with payload templating.
  - `conditional_branch`: Dynamic JavaScript expression evaluation on previous step outputs.
  - `approval_gate`: Pauses workflow execution until an authorized user (`owner`/`editor`) approves.

- **4 Flexible Trigger Types**:
  - `Manual`: User triggers execution via UI button.
  - `Webhook`: Inbound Hasura Action endpoint for external API calls.
  - `Scheduled`: Cron-based scheduled triggers.
  - `Database Event`: Auto-starts workflows on row changes in `watched_events` table via Hasura Event Triggers.

- **Dual-Layer Permission Architecture**:
  - **Layer 1 (Hasura Row-Level RLS)**: Every table query and mutation filters through `org_members` by `X-Hasura-User-Id`. Complete cross-org data isolation.
  - **Layer 2 (Step-Level & Action Gating)**: Serverless functions and execution handlers verify user roles (`owner`/`editor`/`viewer`) for sensitive step creation and human approval gates.

- **Real-Time Execution Viewer**:
  - Live timeline displaying step progress (`pending` → `running` → `paused` → `completed` / `failed`).
  - Expandable JSON inspection for step input, output, duration, and error tracebacks.

- **Multi-Tenant Organization Management**:
  - Organization switcher, member invitation, role management (`owner`, `editor`, `viewer`).
  - Usage quota meter (calls used / allowed per monthly period).

---

## 📐 Architecture & Data Model

```
Organizations (org_id)
 ├── Org Members (user_id, role)
 └── Workflows
      ├── Workflow Steps (order, step_type, config)
      ├── Workflow Triggers (type, config)
      └── Workflow Runs (status, triggered_by)
           └── Step Runs (status, input, output, approved_by)
```

- **Database View**: `org_usage_stats` calculates aggregate monthly runs, success/failure counts, and average duration per org.

---

## 🛠️ Project Structure

```
Vocallabs Assignment/
├── workflow-builder/
│   ├── src/
│   │   ├── app/
│   │   │   ├── page.tsx                       # Authentication (Sign in / Sign up)
│   │   │   ├── dashboard/
│   │   │   │   ├── page.tsx                   # Analytics & Recent Workflows
│   │   │   │   ├── workflows/                 # Workflows list & builder
│   │   │   │   │   ├── new/page.tsx           # Visual workflow builder
│   │   │   │   │   └── [id]/page.tsx          # Execution detail & live viewer
│   │   │   │   ├── org/page.tsx               # Organization & member manager
│   │   │   │   └── settings/page.tsx          # User profile & ID settings
│   │   │   └── globals.css                    # Clean minimal design system
│   │   └── lib/
│   │       ├── nhost.ts                       # Nhost client instance
│   │       ├── types.ts                       # Domain TypeScript types
│   │       ├── workflow-runner.ts             # Direct execution engine & Groq client
│   │       └── graphql/                       # Queries, mutations, subscriptions
│   ├── functions/                             # Nhost serverless functions
│   │   ├── trigger-workflow-run.ts            # Orchestration engine handler
│   │   ├── approve-step.ts                    # Approval gate handler
│   │   ├── webhook-trigger.ts                 # Webhook trigger handler
│   │   ├── scheduled-trigger.ts               # Cron trigger handler
│   │   └── db-event-trigger.ts                # Event trigger handler
│   └── nhost/
│       ├── migrations/                        # SQL schema up.sql & down.sql
│       ├── seeds/                             # Demo seed data
│       └── metadata/                          # Hasura metadata (tables, actions, triggers)
├── WRITEUP.md                                 # ~1 page architecture design writeup
├── README.md                                  # This documentation
└── assignment.md                              # Original assignment requirements
```

---

## 🚀 Local Setup & Installation

### Prerequisites
- Node.js ≥ 18
- npm or yarn

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/jayyx3/Vocallabs_assignment.git
cd Vocallabs_assignment/workflow-builder
npm install
```

### 2. Environment Variables (`.env.local`)
Create `workflow-builder/.env.local` based on `.env.local.example`:

```env
NEXT_PUBLIC_NHOST_SUBDOMAIN=hbdckhzitsdekyjdbcgc
NEXT_PUBLIC_NHOST_REGION=ap-south-1
NEXT_PUBLIC_NHOST_BACKEND_URL=https://hbdckhzitsdekyjdbcgc.hasura.ap-south-1.nhost.run

GROQ_API_KEY=your_groq_api_key

NHOST_HASURA_URL=https://hbdckhzitsdekyjdbcgc.hasura.ap-south-1.nhost.run/v1/graphql
NHOST_ADMIN_SECRET=your_admin_secret
```

### 3. Run Development Server
```bash
npm run dev
```
Open **`http://localhost:3000`** in your browser.

---

## 📜 Design Write-Up Summary

For detailed architectural justification, see [`WRITEUP.md`](./WRITEUP.md):
- **Schema Reasoning**: Why org-centric multi-tenancy with PostgreSQL views scales.
- **Two Permission Layers**: Hasura RLS for data isolation vs. Action handler gating for mid-execution human approval decisions.
- **Approval Gate Architecture**: Two-phase pause/resume state machine.

---

## 📄 License
MIT License.
