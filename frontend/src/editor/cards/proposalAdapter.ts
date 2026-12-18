import type { ChangeProposal, ResumePatch, ResumeTemplateId } from '../types';
import { getResumeTemplate, getSectionLabel } from '../resumeTemplates';
import type { ResumeSectionKey } from '../types';
const labels: Record<string, string> = {
  basics: '个人信息', name: '姓名 / 名称', headline: '个人简介', photo: '个人照片',
  phone: '电话', email: '邮箱', location: '所在地', school: '学校', company: '公司',
  organization: '组织', title: '标题', role: '角色', major: '专业', degree: '学位',
  gpa: 'GPA', startDate: '开始时间', endDate: '结束时间', coursework: '主修课程',
  highlights: '亮点', bullets: '经历描述', techStack: '技术栈', label: '分类',
  description: '描述', level: '程度', date: '日期', url: '链接', value: '内容',
  templateId: '简历模板', sectionOrder: '章节顺序', formatting: '格式', lineSpacing: '行距',
};

// Keep nested details: the old title-only summary silently hid changed bullets.
export const formatProposalValue = (value: unknown, key = ''): string => {
  if (value == null || value === '') return '（空）';
  if (key === 'photo') return '个人照片';
  if (key === 'templateId') return getResumeTemplate(value).shortName;
  if (typeof value === 'string') {
    if (/^\s*(?:\[|\{)/.test(value)) {
      try { return formatProposalValue(JSON.parse(value), key); } catch { /* Historical prose stays as text. */ }
    }
    return value.startsWith('data:image/') ? '个人照片' : value;
  }
  if (Array.isArray(value)) {
    return value.length ? value.map((item, index) => `${index + 1}. ${formatProposalValue(item)}`).join('\n') : '（空列表）';
  }
  if (typeof value === 'object') {
    return Object.entries(value).filter(([field]) => field !== 'id')
      .map(([field, item]) => `${labels[field] || field}：${formatProposalValue(item, field)}`).join('\n') || '（空）';
  }
  return String(value);
};

export const proposalEditKind = (patch: ResumePatch): 'text' | 'lines' | undefined => {
  if (patch.op === 'remove' || patch.path === '/basics/photo' || /^\/(templateId|sectionOrder|formatting)(\/|$)/.test(patch.path)) return;
  const value = patch.op === 'add' ? patch.value ?? patch.after : patch.after;
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return 'lines';
  if (typeof value === 'string' && !/^\s*(?:\[|\{)/.test(value) && !value.startsWith('data:image/')) return 'text';
};

const patchLabel = (path: string, templateId: ResumeTemplateId) => path.slice(1).split('/').map((part, index) => {
  if (/^\d+$/.test(part)) return `第 ${Number(part) + 1} 项`;
  if (index === 0 && getResumeTemplate(templateId).defaultSectionOrder.includes(part as ResumeSectionKey)) {
    return getSectionLabel(part as ResumeSectionKey, templateId);
  }
  return labels[part] || part;
}).join(' · ');

export const proposalToCompareCard = (proposal: ChangeProposal, templateId: ResumeTemplateId = 'tech-elegant-v1') => {
  const changes = proposal.patches.map((patch) => {
    const next = patch.op === 'add' ? patch.value ?? patch.after : patch.after;
    const editKind = proposalEditKind(patch);
    return {
      id: patch.id, label: patchLabel(patch.path, templateId),
      before: patch.op === 'add' ? '（新增内容）' : formatProposalValue(patch.before, patch.path.split('/').pop()),
      proposed: patch.op === 'remove' ? '（删除此项）' : formatProposalValue(next, patch.path.split('/').pop()),
      editKind,
      draftValue: editKind === 'lines' ? (next as string[]).join('\n') : editKind === 'text' ? String(next) : undefined,
    };
  });
  return {
    id: proposal.id, title: proposal.title,
    status: proposal.status === 'pending' ? 'pending' : 'completed',
    statusLabel: { pending: '待选择', accepted: '已采用', rejected: '未采用', superseded: '已被新提案替代' }[proposal.status],
    rationale: proposal.rationale, before: '', proposed: '', path: '', evidence: '',
    risk: (proposal.risk_notes || []).join('\n'), changes,
    allowOwnVersion: changes.some((change) => change.editKind),
  };
};

export const proposalTextOverrides = (proposal: ChangeProposal, edits: Record<string, string>) =>
  Object.fromEntries(proposal.patches.flatMap((patch) => {
    const text = edits[patch.id]?.trim();
    const kind = proposalEditKind(patch);
    if (!text || !kind) return [];
    return [[patch.id, kind === 'lines' ? text.split('\n').map((line) => line.trim()).filter(Boolean) : text]];
  }));
