// Generated from FastAPI OpenAPI. Run make contracts after changing routes.

export type AccountHome = {
  paid_workspace_id: string | null;
};

export type Agent = {
  active: boolean;
  id: string;
  name: string;
};

export type AgentConfig = {
  business_context?: string;
  fallback_message?: string;
  greeting?: string;
  instructions?: string;
  language?: "auto" | "English" | "Hindi" | "Telugu" | "Tamil" | "Kannada" | "Malayalam" | "Marathi" | "Bengali" | "Gujarati";
  model?: "gemini-3.1-flash-lite" | "gemini-3.5-flash-lite";
  name: string;
  personality?: string;
  response_style?: "concise" | "balanced" | "detailed";
  tools?: Array<"business_profile" | "human_handoff">;
};

export type AgentCreate = {
  name: string;
};

export type AgentState = {
  active: boolean;
};

export type AgentStudio = {
  active: boolean;
  config: AgentConfig;
  draft_revision: number;
  id: string;
  performance: Performance;
  published_version: string | null;
  runs: Array<TestRun>;
  versions: Array<AgentVersion>;
};

export type AgentVersion = {
  config: AgentConfig;
  id: string;
  published_at: string;
  version_number: number;
};

export type AuditEvent = {
  action: string;
  id: string;
  occurred_at: string;
  resource_id: string;
  resource_type: string;
};

export type BillingStatus = {
  can_cancel?: boolean;
  cancelling?: boolean;
  checkout_key_id?: string | null;
  checkout_subscription_id?: string | null;
  checkout_url?: string | null;
  eligible: boolean;
  features: Array<string>;
  mode: string;
  paid_through?: string | null;
  plan_id?: string | null;
  plan_name?: string | null;
  state: string;
  terms?: SubscriptionTerms | null;
};

export type BusinessProfile = {
  business_email?: string | null;
  business_goals?: string | null;
  business_location?: string | null;
  business_name: string;
  business_phone?: string | null;
  completed_at: string | null;
  description?: string | null;
  industry?: string | null;
  preferred_language?: string | null;
  products_services?: string | null;
  revision: number;
  step: number;
  target_customers?: string | null;
  updated_at: string;
  website_url?: string | null;
  working_hours?: string | null;
  workspace_id: string;
};

export type Connection = {
  code: string;
  detail: string;
  item_count?: number | null;
  last_activity_at?: string | null;
  state: "available" | "test_configured" | "sandbox" | "not_available";
};

export type Conversation = {
  created_at: string;
  id: string;
  title: string;
};

export type ConversationTitle = {
  title: string;
};

export type CrawlInput = {
  batch?: number;
  page_limit?: number | null;
  share_sources?: boolean;
  url: string;
};

export type CrawlRun = {
  batch: number;
  can_resume: boolean;
  error_code: string | null;
  finished_at: string | null;
  id: string;
  pages: Array<CrawledPage>;
  pages_checked: number;
  pages_indexed: number;
  requested_limit: number | null;
  root_url: string;
  share_sources: boolean;
  started_at: string;
  status: "processing" | "completed" | "failed";
};

export type CrawledPage = {
  category: string;
  error_code: string | null;
  headings: Array<string>;
  source_id: string | null;
  status: "indexed" | "duplicate" | "failed";
  title: string | null;
  url: string;
};

export type DashboardActivity = {
  action: string;
  id: string;
  occurred_at: string;
};

export type Decision = {
  approve: boolean;
};

export type Deployment = {
  agent_id: string;
  allowed_origin: string;
  enabled: boolean;
  public_id: string;
};

export type DraftUpdate = {
  config: AgentConfig;
  revision: number;
};

export type FileInput = {
  agent_visible?: boolean;
  content_base64: string;
  filename: string;
  title: string;
};

export type ImproveInstructionsInput = {
  instructions: string;
  model: "gemini-3.1-flash-lite" | "gemini-3.5-flash-lite";
  name: string;
  personality: string;
};

export type ImprovedInstructions = {
  instructions: string;
};

export type InboxMessage = {
  body: string;
  created_at: string;
  id: string;
  kind: string;
};

export type InboxThread = {
  assignee_id: string | null;
  channel: "website" | "whatsapp" | "instagram" | "messenger" | "email";
  customer_contact: string;
  customer_name: string;
  id: string;
  mode: "human" | "ai";
  status: string;
  subject: string;
  updated_at: string;
};

export type IntegrationOverview = {
  connections: Array<Connection>;
  workspace_eligible: boolean;
};

export type Invite = {
  email: string;
  role: "manager" | "support" | "viewer";
};

export type InviteCode = {
  code: string;
  expires_at: string;
};

export type KnowledgeAnswer = {
  answer: string;
  grounded: boolean;
  source_ids: Array<string>;
  source_titles: Array<string>;
};

export type KnowledgeDetail = {
  agent_visible: boolean;
  byte_size: number;
  chunks: number;
  content: string;
  error_code: string | null;
  id: string;
  kind: "file" | "website" | "faq" | "product" | "policy";
  revision: number;
  source_url: string | null;
  state: "ready" | "failed";
  title: string;
  updated_at: string;
};

export type KnowledgeSource = {
  agent_visible: boolean;
  byte_size: number;
  chunks: number;
  error_code: string | null;
  id: string;
  kind: "file" | "website" | "faq" | "product" | "policy";
  revision: number;
  source_url: string | null;
  state: "ready" | "failed";
  title: string;
  updated_at: string;
};

export type KnowledgeTest = {
  question: string;
};

export type Lead = {
  created_at: string;
  email: string;
  id: string;
  name: string;
  requirement: string;
};

export type LeadInput = {
  consent: boolean;
  email: string;
  name: string;
  requirement?: string;
  token: string;
};

export type Login = {
  email: string;
  password: string;
};

export type Member = {
  role: "owner" | "manager" | "support" | "viewer";
  user_id: string;
};

export type MessageInput = {
  body: string;
  kind: "human" | "note";
};

export type PaidDashboard = {
  active_agents: number | null;
  activity: Array<DashboardActivity>;
  activity_available: boolean;
  agent_limit: number | null;
  alerts: Array<string>;
  generated_at: string;
  paid_through: string;
  plan_name: string;
  workspace_id: string;
  workspace_name: string;
};

export type Performance = {
  average_latency_ms: number | null;
  completed: number;
  failed: number;
  handoffs: number;
  input_tokens: number;
  output_tokens: number;
  pending: number;
};

export type PlanLimits = {
  agents: number;
  ai_messages: number;
  ai_tokens: number;
  integrations: number;
  knowledge_bytes: number;
  team_members: number;
};

export type Profile = {
  name: string;
};

export type Prompt = {
  message: string;
};

export type Proposal = {
  agent_id: string;
  kind: "none" | "create_agent" | "pause_agent" | "activate_agent";
  name: string;
};

export type PublicPlan = {
  checkout_available: boolean;
  code: string;
  currency: string;
  id: string;
  interval: "week" | "month" | "year";
  limits: PlanLimits;
  name: string;
  price_minor: number;
  quota_reset_interval: "week" | "month";
};

export type QuotaUsage = {
  active_agents: number;
  agent_limit: number;
  replies_reserved: number;
  replies_used: number;
  reply_limit: number;
  window_end: string;
  window_start: string;
};

export type Redeem = {
  token: string;
};

export type Revision = {
  revision: number;
};

export type RunInput = {
  sample_text?: string;
};

export type SaveBusinessProfile = {
  business_email?: string | null;
  business_goals?: string | null;
  business_location?: string | null;
  business_name: string;
  business_phone?: string | null;
  complete?: boolean;
  description?: string | null;
  industry?: string | null;
  preferred_language?: string | null;
  products_services?: string | null;
  revision: number;
  step: number;
  target_customers?: string | null;
  website_url?: string | null;
  working_hours?: string | null;
};

export type SessionStart = {
  origin: string;
};

export type SourceInput = {
  agent_visible?: boolean;
  content: string;
  kind: "file" | "website" | "faq" | "product" | "policy";
  source_url?: string | null;
  title: string;
};

export type StartCheckout = {
  plan_id: string;
};

export type StudioOptions = {
  languages: Array<"auto" | "English" | "Hindi" | "Telugu" | "Tamil" | "Kannada" | "Malayalam" | "Marathi" | "Bengali" | "Gujarati">;
  models: Array<"gemini-3.1-flash-lite" | "gemini-3.5-flash-lite">;
  tools: Array<"business_profile" | "human_handoff">;
};

export type SubscriptionTerms = {
  currency: string;
  interval: "week" | "month" | "year";
  name: string;
  price_minor: number;
  quota_reset_interval: "week" | "month";
  reply_limit: number;
};

export type TestPrompt = {
  message: string;
  revision: number;
};

export type TestRun = {
  answer: string | null;
  created_at: string;
  draft_revision: number;
  handoff_requested: boolean;
  id: string;
  input_tokens: number;
  latency_ms: number | null;
  output_tokens: number;
  prompt: string;
  state: "pending" | "completed" | "failed";
  tool_trace: Array<string>;
};

export type ThreadInput = {
  channel?: "website" | "whatsapp" | "instagram" | "messenger" | "email";
  customer_contact?: string;
  customer_name: string;
  message: string;
  subject?: string;
};

export type ThreadUpdate = {
  assignee_id?: string | null;
  mode?: "human" | "ai" | null;
  status?: "open" | "closed" | null;
};

export type Token = {
  access_token: string;
  expires_in?: number;
};

export type Turn = {
  action_completed: boolean;
  answer: string | null;
  created_at: string;
  id: string;
  prompt: string;
  proposal: Proposal | null;
  state: "pending" | "completed" | "failed";
};

export type VerifyPayment = {
  razorpay_payment_id: string;
  razorpay_signature: string;
  razorpay_subscription_id: string;
};

export type VisibilityInput = {
  agent_visible: boolean;
};

export type WebsiteInput = {
  agent_visible?: boolean;
  title?: string | null;
  url: string;
};

export type WidgetAnswer = {
  answer: string;
  handoff_requested: boolean;
  sources: Array<string>;
};

export type WidgetMessage = {
  key: string;
  message: string;
  token: string;
};

export type WidgetSession = {
  agent_name: string;
  greeting: string;
  token: string;
};

export type Workflow = {
  condition_contains: string;
  created_at: string;
  enabled: boolean;
  id: string;
  name: string;
  notification_text: string;
  requires_approval: boolean;
  revision: number;
  trigger_kind: string;
  updated_at: string;
};

export type WorkflowInput = {
  condition_contains?: string;
  enabled?: boolean;
  name: string;
  notification_text: string;
  requires_approval?: boolean;
  trigger_kind: "manual" | "inbox_created";
};

export type WorkflowNotification = {
  body: string;
  created_at: string;
  id: string;
  run_id: string;
};

export type WorkflowRun = {
  attempts: number;
  created_at: string;
  finished_at: string | null;
  id: string;
  state: string;
  trigger_kind: string;
  workflow_id: string;
  workflow_revision: number;
};

export type WorkflowUpdate = {
  condition_contains?: string;
  enabled?: boolean;
  name: string;
  notification_text: string;
  requires_approval?: boolean;
  revision: number;
  trigger_kind: "manual" | "inbox_created";
};

export type Workspace = {
  currency: string;
  id: string;
  name: string;
  role: "owner" | "manager" | "support" | "viewer";
  slug: string;
  timezone: string;
};

export type Transport = <T>(method: string, path: string, body?: unknown, key?: string) => Promise<T>;
export const createClient = (send: Transport) => ({
  acceptInvite: (workspace_id: string, body: Redeem) => send<void>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/members/invitations/accept`, body),
  addInboxMessage: (workspace_id: string, thread_id: string, body: MessageInput) => send<InboxMessage>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/inbox/${encodeURIComponent(thread_id)}/messages`, body),
  cancelSubscription: (workspace_id: string) => send<BillingStatus>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/billing/cancel`),
  captureWidgetLead: (body: LeadInput) => send<Lead>("POST", `/api/v1/widget/lead`, body),
  confirmAssistantAction: (workspace_id: string, conversation_id: string, turn_id: string) => send<Turn>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations/${encodeURIComponent(conversation_id)}/turns/${encodeURIComponent(turn_id)}/confirm`),
  crawlKnowledgeWebsite: (workspace_id: string, body: CrawlInput, key: string) => send<CrawlRun>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/crawl`, body, key),
  createAgent: (workspace_id: string, body: AgentCreate, key: string) => send<Agent>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents`, body, key),
  createInboxThread: (workspace_id: string, body: ThreadInput) => send<InboxThread>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/inbox`, body),
  createKnowledge: (workspace_id: string, body: SourceInput, key: string) => send<KnowledgeDetail>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge`, body, key),
  createWorkflow: (workspace_id: string, body: WorkflowInput, key: string) => send<Workflow>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows`, body, key),
  createWorkspace: (body: Profile, key: string) => send<Workspace>("POST", `/api/v1/workspaces`, body, key),
  decideWorkflowRun: (workspace_id: string, run_id: string, body: Decision) => send<WorkflowRun>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/runs/${encodeURIComponent(run_id)}/decision`, body),
  deleteAgent: (workspace_id: string, agent_id: string) => send<void>("DELETE", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}`),
  deleteAssistantConversation: (workspace_id: string, conversation_id: string) => send<void>("DELETE", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations/${encodeURIComponent(conversation_id)}`),
  deleteKnowledge: (workspace_id: string, source_id: string) => send<void>("DELETE", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/${encodeURIComponent(source_id)}`),
  deployWidget: (workspace_id: string, agent_id: string) => send<Deployment>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/widget`),
  ensureAccount: () => send<Workspace>("POST", `/api/v1/workspaces/personal`),
  getAccountHome: () => send<AccountHome>("GET", `/api/v1/account/home`),
  getAgentOptions: (workspace_id: string) => send<StudioOptions>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/options`),
  getAgentStudio: (workspace_id: string, agent_id: string) => send<AgentStudio>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/studio`),
  getAssistantConversation: (workspace_id: string, conversation_id: string) => send<Array<Turn>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations/${encodeURIComponent(conversation_id)}`),
  getBilling: (workspace_id: string) => send<BillingStatus>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/billing`),
  getBusinessProfile: (workspace_id: string) => send<BusinessProfile>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/business-profile`),
  getIntegrationOverview: (workspace_id: string) => send<IntegrationOverview>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/integrations`),
  getKnowledge: (workspace_id: string, source_id: string) => send<KnowledgeDetail>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/${encodeURIComponent(source_id)}`),
  getPaidDashboard: (workspace_id: string) => send<PaidDashboard>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/dashboard`),
  getQuotaUsage: (workspace_id: string) => send<QuotaUsage>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/billing/usage`),
  getWidgetDeployment: (workspace_id: string, agent_id: string) => send<Deployment | null>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/widget`),
  getWorkspace: (workspace_id: string) => send<Workspace>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}`),
  importKnowledgeWebsite: (workspace_id: string, body: WebsiteInput, key: string) => send<KnowledgeDetail>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/import`, body, key),
  improveAgentInstructions: (workspace_id: string, agent_id: string, body: ImproveInstructionsInput) => send<ImprovedInstructions>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/instructions/improve`, body),
  inviteMember: (workspace_id: string, body: Invite, key: string) => send<InviteCode>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/members/invitations`, body, key),
  listAgents: (workspace_id: string) => send<Array<Agent>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents`),
  listAssistantConversations: (workspace_id: string) => send<Array<Conversation>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations`),
  listInboxMessages: (workspace_id: string, thread_id: string) => send<Array<InboxMessage>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/inbox/${encodeURIComponent(thread_id)}/messages`),
  listInboxThreads: (workspace_id: string) => send<Array<InboxThread>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/inbox`),
  listKnowledge: (workspace_id: string) => send<Array<KnowledgeSource>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge`),
  listKnowledgeCrawls: (workspace_id: string) => send<Array<CrawlRun>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/crawls`),
  listMembers: (workspace_id: string) => send<Array<Member>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/members`),
  listPlans: () => send<Array<PublicPlan>>("GET", `/api/v1/plans`),
  listWidgetLeads: (workspace_id: string) => send<Array<Lead>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/leads`),
  listWorkflowNotifications: (workspace_id: string) => send<Array<WorkflowNotification>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/notifications`),
  listWorkflowRuns: (workspace_id: string) => send<Array<WorkflowRun>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/runs`),
  listWorkflows: (workspace_id: string) => send<Array<Workflow>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows`),
  listWorkspaces: () => send<Array<Workspace>>("GET", `/api/v1/workspaces`),
  publishAgent: (workspace_id: string, agent_id: string, body: Revision, key: string) => send<AgentStudio>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/publish`, body, key),
  recentAudit: (workspace_id: string) => send<Array<AuditEvent>>("GET", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/audit`),
  removeMember: (workspace_id: string, user_id: string) => send<void>("DELETE", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/members/${encodeURIComponent(user_id)}`),
  renameAssistantConversation: (workspace_id: string, conversation_id: string, body: ConversationTitle) => send<Conversation>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations/${encodeURIComponent(conversation_id)}`, body),
  renameWorkspace: (workspace_id: string, body: Profile) => send<Workspace>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}`, body),
  retryWorkflowRun: (workspace_id: string, run_id: string) => send<WorkflowRun>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/runs/${encodeURIComponent(run_id)}/retry`),
  runWorkflow: (workspace_id: string, workflow_id: string, body: RunInput, key: string) => send<WorkflowRun>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/${encodeURIComponent(workflow_id)}/run`, body, key),
  sandboxLogin: (body: Login) => send<Token>("POST", `/api/v1/auth/sandbox`, body),
  saveAgentDraft: (workspace_id: string, agent_id: string, body: DraftUpdate) => send<AgentStudio>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/draft`, body),
  saveBusinessProfile: (workspace_id: string, body: SaveBusinessProfile) => send<BusinessProfile>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/business-profile`, body),
  sendAssistantMessage: (workspace_id: string, conversation_id: string, body: Prompt, key: string) => send<Turn>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/assistant/conversations/${encodeURIComponent(conversation_id)}/turns`, body, key),
  sendWidgetMessage: (body: WidgetMessage) => send<WidgetAnswer>("POST", `/api/v1/widget/message`, body),
  setAgentState: (workspace_id: string, agent_id: string, body: AgentState) => send<Agent>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}`, body),
  setKnowledgeVisibility: (workspace_id: string, source_id: string, body: VisibilityInput) => send<KnowledgeDetail>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/${encodeURIComponent(source_id)}/visibility`, body),
  startCheckout: (workspace_id: string, body: StartCheckout) => send<BillingStatus>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/billing/checkout`, body),
  startWidgetSession: (public_id: string, body: SessionStart) => send<WidgetSession>("POST", `/api/v1/widget/${encodeURIComponent(public_id)}/session`, body),
  testAgent: (workspace_id: string, agent_id: string, body: TestPrompt, key: string) => send<TestRun>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/agents/${encodeURIComponent(agent_id)}/test`, body, key),
  testKnowledge: (workspace_id: string, body: KnowledgeTest) => send<KnowledgeAnswer>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/test`, body),
  updateInboxThread: (workspace_id: string, thread_id: string, body: ThreadUpdate) => send<InboxThread>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/inbox/${encodeURIComponent(thread_id)}`, body),
  updateKnowledge: (workspace_id: string, source_id: string, body: SourceInput) => send<KnowledgeDetail>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/${encodeURIComponent(source_id)}`, body),
  updateWorkflow: (workspace_id: string, workflow_id: string, body: WorkflowUpdate) => send<Workflow>("PATCH", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/workflows/${encodeURIComponent(workflow_id)}`, body),
  uploadKnowledge: (workspace_id: string, body: FileInput, key: string) => send<KnowledgeDetail>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/knowledge/upload`, body, key),
  verifyCheckout: (workspace_id: string, body: VerifyPayment) => send<BillingStatus>("POST", `/api/v1/workspaces/${encodeURIComponent(workspace_id)}/billing/verify`, body),
});
