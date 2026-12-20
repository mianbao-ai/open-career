export type ResumeAudience = 'hr' | 'graduate_examiner' | 'internship_recruiter' | 'general';

export type ResumeSkillId = 'compress_one_page';

export type AgentActivityState = 'running' | 'completed' | 'waiting' | 'error';

export interface AgentActivity {
  id: string;
  skillId?: string;
  label: string;
  state: AgentActivityState;
  startedAt: string;
  completedAt?: string;
}

export type ResumePurpose =
  | 'graduate_reexamination'
  | 'internship'
  | 'campus_recruitment'
  | 'social_recruitment'
  | 'other'
  | 'undecided';

export interface ResumeGoal {
  purpose: ResumePurpose;
  target_organization?: string;
  target_role?: string;
  research_direction?: string;
  job_description?: string;
  additional_context?: string;
  confirmed_at?: string;
}

export interface ResumeInlineMark {
  start: number;
  end: number;
  bold: true;
}

export type ResumeLineSpacing = 1.15 | 1.3 | 1.45 | 1.6 | 1.8;

export type ResumeTemplateId =
  | 'postgraduate-interview-v1'
  | 'campus-recruiting-v1'
  | 'campus-sidebar-v1'
  | 'ats-classic-v1'
  | 'tech-elegant-v1'
  | 'modern-sidebar-v1'
  | 'senior-dense-v1';

export type ResumeTemplateLayout = 'single' | 'timeline' | 'sidebar' | 'dense';

export type ResumeSectionKey =
  | 'education'
  | 'research'
  | 'experiences'
  | 'projects'
  | 'skills'
  | 'awards'
  | 'selfEvaluation'
  | 'languages'
  | 'courses'
  | 'strengths'
  | 'volunteering'
  | 'interests'
  | 'industryExpertise'
  | 'custom';

export interface ResumeProfileExtra {
  id: string;
  label: string;
  value: string;
}

export interface ResumeProfileLink {
  id?: string;
  label: string;
  url: string;
}

export interface ResumeBasics {
  name: string;
  headline?: string;
  photo?: string;
  gender?: string;
  phone?: string;
  email?: string;
  location?: string;
  extras?: ResumeProfileExtra[];
  links?: ResumeProfileLink[];
  contactOrder?: string[];
}

export interface ResumeSectionItem {
  id: string;
  school?: string;
  company?: string;
  name?: string;
  title?: string;
  role?: string;
  label?: string;
  description?: string;
  level?: string;
  provider?: string;
  organization?: string;
  major?: string;
  degree?: string;
  gpa?: string;
  coursework?: string;
  startDate?: string;
  endDate?: string;
  date?: string;
  highlights?: unknown[];
  bullets?: unknown[];
  techStack?: unknown[];
  skills?: unknown[];
}

export interface ResumeDocument {
  id: string;
  userId: string;
  sourceResumeId?: string;
  title: string;
  targetRole?: string;
  audience: ResumeAudience;
  locale: 'zh-CN' | 'en-US';
  templateId: ResumeTemplateId;
  sectionOrder: ResumeSectionKey[];
  basics: ResumeBasics;
  education: ResumeSectionItem[];
  projects: ResumeSectionItem[];
  experiences: ResumeSectionItem[];
  research: ResumeSectionItem[];
  awards: ResumeSectionItem[];
  skills: ResumeSectionItem[];
  selfEvaluation?: string;
  languages: ResumeSectionItem[];
  courses: ResumeSectionItem[];
  strengths: ResumeSectionItem[];
  volunteering: ResumeSectionItem[];
  interests: ResumeSectionItem[];
  industryExpertise: ResumeSectionItem[];
  custom: ResumeSectionItem[];
  formatting?: {
    entries?: Record<string, { bold?: boolean }>;
    inline?: Record<string, ResumeInlineMark[]>;
    lineSpacing?: ResumeLineSpacing;
    accentColor?: string;
  };
  goal?: ResumeGoal;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface ResumePatch {
  id: string;
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: unknown;
  before?: unknown;
  after?: unknown;
}

export interface ChangeProposal {
  id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'superseded';
  title: string;
  rationale: string;
  patches: ResumePatch[];
  risk_notes: string[];
  created_at: string;
}

export interface ClarifyingQuestionOption {
  id: string;
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface ClarifyingQuestion {
  id: string;
  title: string;
  allow_other?: boolean;
  options: ClarifyingQuestionOption[];
}

export interface ToolStep {
  id: string;
  name: string;
  title: string;
  state: 'running' | 'done' | 'error';
  summary?: string;
}

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  intent?: string;
  proposals?: ChangeProposal[];
  questions?: ClarifyingQuestion[];
  activity?: AgentActivity;
  tools?: ToolStep[];
  created_at: string;
}
