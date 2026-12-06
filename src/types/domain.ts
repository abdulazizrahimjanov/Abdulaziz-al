export type AIProviderId =
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'deepseek'
  | 'mistral'
  | 'openrouter';

export type AIMode = 'AUTO' | 'MANUAL';

export type RequestCategory =
  | 'general'
  | 'coding'
  | 'reasoning'
  | 'image_analysis'
  | 'document_analysis'
  | 'translation'
  | 'voice'
  | 'tool_execution';

export type ConnectionStatus = 'connected' | 'error' | 'disabled' | 'untested';

export interface ProviderModelSpec {
  id: string;
  provider: AIProviderId;
  displayName: string;
  contextWindow: number;
  supportsStreaming: boolean;
  supportsVision: boolean;
  supportsTools: boolean;
  supportsAudio: boolean;
  inputCostPer1M: number;
  outputCostPer1M: number;
  latencyTier: 'fast' | 'balanced' | 'deep';
  strengths: RequestCategory[];
}

export interface ProviderDefinition {
  id: AIProviderId;
  name: string;
  shortName: string;
  descriptionUz: string;
  docsUrl: string;
  supportsModelListing: boolean;
  supportsEmbeddings: boolean;
  supportsSTT: boolean;
  supportsTTS: boolean;
  defaultModels: ProviderModelSpec[];
}

export interface AIConnectionMetadata {
  id: string;
  uid: string;
  provider: AIProviderId;
  label: string;
  enabled: boolean;
  status: ConnectionStatus;
  defaultModel: string;
  selectedModels: string[];
  maskedKeyHint: string;
  lastTestedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserRootSettings {
  uid: string;
  email: string;
  displayName: string;
  role: 'user';
  defaultMode: AIMode;
  theme: 'dark' | 'light';
  language: 'uz' | 'en' | 'ru';
  memoryEnabled: boolean;
  voiceAutoSpeak: boolean;
}

export interface Conversation {
  id: string;
  uid: string;
  title: string;
  mode: AIMode;
  selectedModelId?: string;
  messageCount: number;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  base64Data?: string;
  textContent?: string;
}

export interface ChatMessage {
  id: string;
  uid: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  modelId?: string;
  providerId?: AIProviderId;
  routingReason?: string;
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  estimatedCostUsd?: number;
  latencyMs?: number;
  attachmentsCount?: number;
  usageSource?: 'provider_reported' | 'estimated';
  createdAt: string;
}

export interface MemoryItem {
  id: string;
  uid: string;
  category: 'preference' | 'project' | 'context' | 'fact';
  title: string;
  content: string;
  source: 'manual' | 'assistant_suggested';
  enabled: boolean;
  embeddingConfigured: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UsageRecord {
  id: string;
  uid: string;
  provider: AIProviderId;
  modelId: string;
  requestType: 'chat' | 'stream' | 'file' | 'image' | 'voice_stt' | 'voice_tts' | 'screen';
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  usageSource: 'provider_reported' | 'estimated';
  success: boolean;
  errorCode?: string;
  latencyMs: number;
  createdAt: string;
}

export interface UserFileRecord {
  id: string;
  uid: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  category: 'image' | 'document' | 'code' | 'audio' | 'screenshot';
  summary?: string;
  extractedTextPreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ManagedDevice {
  id: string;
  uid: string;
  name: string;
  platform: 'android' | 'windows';
  status: 'paired' | 'active' | 'stopped' | 'offline';
  screenSharingActive: boolean;
  accessibilityEnabled: boolean;
  emergencyStopped: boolean;
  lastSeenAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type DeviceActionType =
  | 'tap'
  | 'scroll'
  | 'type'
  | 'back'
  | 'launch_app'
  | 'screenshot'
  | 'emergency_stop';

export interface ScreenActionPlan {
  action: DeviceActionType;
  target: string;
  requires_confirmation: boolean;
  reasoningUz: string;
  coordinates?: { x: number; y: number };
  textInput?: string;
}

export interface ActionLog {
  id: string;
  uid: string;
  deviceId: string;
  actionType: DeviceActionType;
  target: string;
  requiresConfirmation: boolean;
  approved: boolean;
  status: 'pending' | 'approved' | 'executed' | 'rejected' | 'stopped';
  details?: string;
  createdAt: string;
}

export type NavSection =
  | 'chat'
  | 'providers'
  | 'memory'
  | 'voice'
  | 'screen'
  | 'files'
  | 'settings';
