import type {
  ResumeDocument,
  ResumeSectionKey,
  ResumeTemplateId,
  ResumeTemplateLayout,
} from './types';

export interface ResumeTemplateDefinition {
  id: ResumeTemplateId;
  name: string;
  shortName: string;
  description: string;
  badge: string;
  layout: ResumeTemplateLayout;
  sidebarSections?: ResumeSectionKey[];
  defaultSectionOrder: ResumeSectionKey[];
}

export const RESUME_SECTION_LABELS: Record<ResumeSectionKey, string> = {
  education: '教育背景',
  research: '科研经历',
  experiences: '实习经历',
  projects: '项目经历',
  skills: '专业技能',
  awards: '荣誉奖项',
  selfEvaluation: '个人评价',
  languages: '语言能力',
  courses: '培训与课程',
  strengths: '个人优势',
  volunteering: '志愿经历',
  interests: '兴趣爱好',
  industryExpertise: '专业领域',
  custom: '自定义模块',
};

export const ALL_RESUME_SECTIONS: ResumeSectionKey[] = [
  'education',
  'research',
  'experiences',
  'projects',
  'skills',
  'awards',
  'selfEvaluation',
  'languages',
  'courses',
  'strengths',
  'volunteering',
  'interests',
  'industryExpertise',
  'custom',
];

export const RESUME_TEMPLATES: Record<ResumeTemplateId, ResumeTemplateDefinition> = {
  'postgraduate-interview-v1': {
    id: 'postgraduate-interview-v1',
    name: '研究生复试',
    shortName: '青墨 · 学术',
    description: '青墨细线与宋体标题，安静呈现教育、科研与学术成果。',
    badge: '复试推荐',
    layout: 'single',
    defaultSectionOrder: [
      'education',
      'research',
      'projects',
      'experiences',
      'awards',
      'skills',
      'selfEvaluation',
      'languages',
      'courses',
      'strengths',
      'volunteering',
      'interests',
      'industryExpertise',
      'custom',
    ],
  },
  'campus-recruiting-v1': {
    id: 'campus-recruiting-v1',
    name: '秋招求职',
    shortName: '雾灰 · 简约',
    description: '雾灰页头搭配整齐的单栏内容，让经历与成果清晰可读。',
    badge: '秋招推荐',
    layout: 'single',
    defaultSectionOrder: [
      'education',
      'experiences',
      'projects',
      'research',
      'skills',
      'awards',
      'selfEvaluation',
      'languages',
      'courses',
      'strengths',
      'volunteering',
      'interests',
      'industryExpertise',
      'custom',
    ],
  },
  'campus-sidebar-v1': {
    id: 'campus-sidebar-v1',
    name: '校园双栏',
    shortName: '海盐 · 校园',
    description: '左侧个人信息与技能，右侧学业与经历，适合校招一页纸。',
    badge: '双栏',
    layout: 'sidebar',
    sidebarSections: ['languages', 'skills', 'interests'],
    defaultSectionOrder: [
      'education',
      'research',
      'projects',
      'experiences',
      'awards',
      'volunteering',
      'skills',
      'languages',
      'selfEvaluation',
      'courses',
      'strengths',
      'interests',
      'industryExpertise',
      'custom',
    ],
  },
  'ats-classic-v1': {
    id: 'ats-classic-v1',
    name: '经典方向',
    shortName: '经典 · 方向',
    description: '参考成熟的一页式简历层级，突出目标岗位、摘要与成果，兼容 ATS。',
    badge: '通用推荐',
    layout: 'single',
    defaultSectionOrder: [
      'education', 'experiences', 'projects', 'research', 'skills', 'awards',
      'selfEvaluation', 'languages', 'courses', 'strengths', 'volunteering',
      'industryExpertise', 'interests', 'custom',
    ],
  },
  'tech-elegant-v1': {
    id: 'tech-elegant-v1',
    name: 'Tech Elegant',
    shortName: '蓝调 · 专业',
    description: '墨蓝姓名、浅色章节条与细线时间轴，适合技术与专业岗位。',
    badge: '默认推荐',
    layout: 'timeline',
    defaultSectionOrder: [
      'experiences', 'projects', 'skills', 'education', 'research', 'awards',
      'selfEvaluation', 'languages', 'courses', 'strengths', 'volunteering',
      'industryExpertise', 'interests', 'custom',
    ],
  },
  'modern-sidebar-v1': {
    id: 'modern-sidebar-v1',
    name: 'Modern Sidebar',
    shortName: '深海 · 双栏',
    description: '主经历与次要信息分栏呈现，适合产品、设计、运营等岗位。',
    badge: '视觉表达',
    layout: 'sidebar',
    defaultSectionOrder: [
      'experiences', 'projects', 'education', 'research', 'selfEvaluation',
      'volunteering', 'skills', 'strengths', 'languages', 'awards', 'courses',
      'industryExpertise', 'interests', 'custom',
    ],
  },
  'senior-dense-v1': {
    id: 'senior-dense-v1',
    name: 'Senior Dense',
    shortName: '琥珀 · 资深',
    description: '为丰富经历优化的高密度版式，保持条目完整并支持稳定多页输出。',
    badge: '资深人才',
    layout: 'dense',
    defaultSectionOrder: [
      'experiences', 'projects', 'research', 'skills', 'education', 'awards',
      'industryExpertise', 'selfEvaluation', 'languages', 'courses', 'strengths',
      'volunteering', 'interests', 'custom',
    ],
  },
};

export const isResumeTemplateId = (value: unknown): value is ResumeTemplateId =>
  typeof value === 'string' && value in RESUME_TEMPLATES;

export const getResumeTemplate = (templateId: unknown): ResumeTemplateDefinition =>
  RESUME_TEMPLATES[isResumeTemplateId(templateId) ? templateId : 'tech-elegant-v1'];

export const normalizeSectionOrder = (
  sectionOrder: unknown,
  templateId: unknown,
): ResumeSectionKey[] => {
  const fallback = getResumeTemplate(templateId).defaultSectionOrder;
  const provided = Array.isArray(sectionOrder)
    ? sectionOrder.filter((key): key is ResumeSectionKey =>
        typeof key === 'string' && ALL_RESUME_SECTIONS.includes(key as ResumeSectionKey)
      )
    : [];
  const unique = provided.filter((key, index) => provided.indexOf(key) === index);
  return [...unique, ...fallback.filter((key) => !unique.includes(key))];
};

export const hasSectionContent = (document: ResumeDocument, key: ResumeSectionKey) => {
  if (key === 'selfEvaluation') return Boolean(document.selfEvaluation?.trim());
  return Array.isArray(document[key]) && document[key].length > 0;
};

export const getSectionLabel = (key: ResumeSectionKey, templateId: ResumeTemplateId) => {
  if (key === 'selfEvaluation' && templateId === 'postgraduate-interview-v1') return '个人陈述';
  if (key === 'experiences' && templateId === 'postgraduate-interview-v1') return '实践经历';
  if (templateId === 'campus-sidebar-v1') {
    if (key === 'education') return '学业情况';
    if (key === 'projects') return '专业实践';
    if (key === 'awards') return '荣誉证书';
    if (key === 'volunteering') return '工作实践';
  }
  return RESUME_SECTION_LABELS[key];
};
