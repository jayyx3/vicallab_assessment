// ============================================================================
// Shared Utilities for Serverless Functions
// ============================================================================

const HASURA_ENDPOINT = process.env.NHOST_HASURA_URL || 'http://localhost:8080/v1/graphql';
const HASURA_ADMIN_SECRET = process.env.NHOST_ADMIN_SECRET || 'nhost-admin-secret';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

// --- Admin GraphQL Client ---
export async function adminGraphQL(query: string, variables: Record<string, unknown> = {}) {
  const res = await fetch(HASURA_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors) {
    console.error('GraphQL errors:', JSON.stringify(json.errors));
    throw new Error(json.errors[0]?.message || 'GraphQL error');
  }
  return json.data;
}

// --- Permission Checker ---
export async function getUserOrgRole(userId: string, orgId: string): Promise<string | null> {
  const data = await adminGraphQL(
    `query GetMembership($user_id: uuid!, $org_id: uuid!) {
      org_members(where: { user_id: { _eq: $user_id }, org_id: { _eq: $org_id } }) {
        role
      }
    }`,
    { user_id: userId, org_id: orgId }
  );
  return data.org_members?.[0]?.role || null;
}

export async function getWorkflowOrgId(workflowId: string): Promise<string | null> {
  const data = await adminGraphQL(
    `query GetWorkflowOrg($id: uuid!) {
      workflows_by_pk(id: $id) { org_id }
    }`,
    { id: workflowId }
  );
  return data.workflows_by_pk?.org_id || null;
}

export async function getStepRunInfo(stepRunId: string) {
  const data = await adminGraphQL(
    `query GetStepRunInfo($id: uuid!) {
      step_runs_by_pk(id: $id) {
        id
        workflow_run_id
        workflow_step_id
        step_order
        status
        step {
          step_type
          config
          workflow {
            id
            org_id
          }
        }
        run: workflow_run {
          id
          workflow_id
          status
        }
      }
    }`,
    { id: stepRunId }
  );
  return data.step_runs_by_pk;
}

// --- Retry Wrapper ---
export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 2,
  baseDelay: number = 1000
): Promise<{ result?: T; error?: string; attempts: number }> {
  let lastError: string = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn();
      return { result, attempts: attempt };
    } catch (err: unknown) {
      lastError = err instanceof Error ? err.message : String(err);
      console.error(`Attempt ${attempt}/${maxAttempts} failed:`, lastError);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, baseDelay * attempt));
      }
    }
  }
  return { error: lastError, attempts: maxAttempts };
}

// --- Step Executors ---
export async function executeLLMCall(config: Record<string, unknown>, prevOutput: unknown): Promise<unknown> {
  const systemPrompt = (config.system_prompt as string) || 'You are a helpful assistant.';
  let userPrompt = (config.user_prompt as string) || '';
  const model = (config.model as string) || 'llama3-8b-8192';
  const temperature = (config.temperature as number) ?? 0.7;
  const maxTokens = (config.max_tokens as number) ?? 1024;

  // Replace template variables
  userPrompt = userPrompt.replace(/\{\{prev_output\}\}/g, JSON.stringify(prevOutput));

  if (!GROQ_API_KEY) {
    // Stubbed response with realistic delay
    await new Promise((r) => setTimeout(r, 1500));
    return {
      model: model,
      content: `[Stubbed LLM Response] Analyzed input: ${JSON.stringify(prevOutput).substring(0, 100)}. The sentiment is positive and the data looks valid.`,
      usage: { prompt_tokens: 50, completion_tokens: 30, total_tokens: 80 },
      stubbed: true,
    };
  }

  const res = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM API error ${res.status}: ${errText}`);
  }

  const json = await res.json();
  return {
    model: json.model,
    content: json.choices?.[0]?.message?.content || '',
    usage: json.usage,
  };
}

export async function executeHTTPRequest(config: Record<string, unknown>, prevOutput: unknown): Promise<unknown> {
  let url = (config.url as string) || '';
  const method = (config.method as string) || 'GET';
  const headers = (config.headers as Record<string, string>) || {};
  let body = (config.body as string) || '';

  // Replace template variables
  url = url.replace(/\{\{prev_output\}\}/g, JSON.stringify(prevOutput));
  body = body.replace(/\{\{prev_output\}\}/g, JSON.stringify(prevOutput));

  const fetchOptions: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
  };

  if (['POST', 'PUT', 'PATCH'].includes(method) && body) {
    fetchOptions.body = body;
  }

  const res = await fetch(url, fetchOptions);
  const responseText = await res.text();
  let responseJson;
  try {
    responseJson = JSON.parse(responseText);
  } catch {
    responseJson = null;
  }

  return {
    status: res.status,
    statusText: res.statusText,
    headers: Object.fromEntries(res.headers.entries()),
    body: responseJson || responseText,
  };
}

export async function executeDBWrite(config: Record<string, unknown>, prevOutput: unknown): Promise<unknown> {
  const tableName = (config.table_name as string) || 'watched_events';
  const columns = (config.columns as Record<string, string>) || {};

  // Build the insert object
  const insertObj: Record<string, unknown> = {};
  for (const [col, valueExpr] of Object.entries(columns)) {
    let val: unknown = valueExpr;
    if (typeof valueExpr === 'string' && valueExpr.includes('{{prev_output}}')) {
      val = JSON.stringify(prevOutput);
    }
    insertObj[col] = val;
  }

  // Use a generic insert mutation
  const mutation = `
    mutation InsertRow($object: ${tableName}_insert_input!) {
      insert_${tableName}_one(object: $object) {
        id
      }
    }
  `;

  try {
    const data = await adminGraphQL(mutation, { object: insertObj });
    return { inserted: true, id: data[`insert_${tableName}_one`]?.id };
  } catch (err: unknown) {
    // Fallback: just record the attempt
    return {
      inserted: false,
      error: err instanceof Error ? err.message : String(err),
      attempted: insertObj,
    };
  }
}

export async function executeNotify(config: Record<string, unknown>, prevOutput: unknown): Promise<unknown> {
  const channel = (config.channel as string) || 'webhook';
  const target = (config.target as string) || '';
  let messageTemplate = (config.message_template as string) || '';

  messageTemplate = messageTemplate.replace(/\{\{prev_output\}\}/g, JSON.stringify(prevOutput));

  if (channel === 'webhook' && target) {
    try {
      await fetch(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: messageTemplate, timestamp: new Date().toISOString() }),
      });
      return { notified: true, channel, target };
    } catch (err: unknown) {
      return { notified: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  // For email/slack: log the notification (would need actual integrations)
  return {
    notified: true,
    channel,
    target,
    message: messageTemplate,
    note: `${channel} notification simulated`,
  };
}

export function evaluateConditionalBranch(
  config: Record<string, unknown>,
  prevOutput: unknown
): { result: boolean; evaluation: string } {
  const condition = (config.condition as string) || 'true';

  try {
    // Safe-ish evaluation: create a function with the previous output as context
    const fn = new Function('output', `return Boolean(${condition})`);
    const result = fn(prevOutput);
    return {
      result: Boolean(result),
      evaluation: `Condition "${condition}" evaluated to ${result}`,
    };
  } catch (err: unknown) {
    return {
      result: false,
      evaluation: `Failed to evaluate condition: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// --- Quota Management ---
export async function checkAndUpdateQuota(orgId: string): Promise<{ allowed: boolean; quota_used: number; quota_limit: number }> {
  const data = await adminGraphQL(
    `query GetOrgQuota($id: uuid!) {
      organizations_by_pk(id: $id) {
        quota_limit
        quota_used
        quota_period_month
        quota_period_year
      }
    }`,
    { id: orgId }
  );

  const org = data.organizations_by_pk;
  if (!org) throw new Error('Organization not found');

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Reset quota if period has rolled over
  if (org.quota_period_month !== currentMonth || org.quota_period_year !== currentYear) {
    await adminGraphQL(
      `mutation ResetQuota($id: uuid!, $month: Int!, $year: Int!) {
        update_organizations_by_pk(
          pk_columns: { id: $id },
          _set: { quota_used: 0, quota_period_month: $month, quota_period_year: $year }
        ) { id }
      }`,
      { id: orgId, month: currentMonth, year: currentYear }
    );
    return { allowed: true, quota_used: 0, quota_limit: org.quota_limit };
  }

  return {
    allowed: org.quota_used < org.quota_limit,
    quota_used: org.quota_used,
    quota_limit: org.quota_limit,
  };
}

export async function incrementQuota(orgId: string): Promise<void> {
  await adminGraphQL(
    `mutation IncrementQuota($id: uuid!) {
      update_organizations_by_pk(pk_columns: { id: $id }, _inc: { quota_used: 1 }) { id quota_used }
    }`,
    { id: orgId }
  );
}
