# FlowForge — AI Agent Workflow Builder

FlowForge is a production-grade, multi-tenant AI Workflow Automation Platform (mini n8n / Zapier) designed specifically for chaining AI agent steps. Built with **nhost** (PostgreSQL + Hasura GraphQL + Auth + Serverless Functions), **Next.js 16**, and **Groq LLM (Llama 3)**.


---

## 🌟 Key Features

- **6 Modular Step Types**: `llm_call` (Groq API), `http_request`, `db_write`, `notify`, `conditional_branch`, `approval_gate`.
- **4 Flexible Trigger Types**: Manual, Webhook, Scheduled (cron), Database Event.
- **Dual-Layer Permission Architecture**: Hasura Row-Level Security (Layer 1) & Serverless Step-Level Gating (Layer 2).
- **Real-Time Execution Viewer**: Live per-step timeline monitoring with human approval gate pause/resume controls.
- **Multi-Tenant Organization Management**: Org switcher, member invitations, role management, and monthly quota tracking.

---

## 🚀 Local Setup

```bash
npm install
npm run dev
```

See the root [`README.md`](../README.md) and [`WRITEUP.md`](../WRITEUP.md) for full architectural documentation.
