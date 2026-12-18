import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { ResumeDocument, ResumeTemplateId } from '../types';
import { RESUME_TEMPLATES } from '../resumeTemplates';

interface ResumeTemplatePanelProps {
  document: ResumeDocument;
  previewTemplateId: ResumeTemplateId;
  onPreview: (templateId: ResumeTemplateId) => void;
  onSelect: (templateId: ResumeTemplateId) => Promise<void>;
  onClose: () => void;
}

const TemplateThumbnail = ({ templateId, name }: { templateId: ResumeTemplateId; name: string }) => (
  <div className={`template-mini template-mini-${templateId}`} aria-hidden="true">
    <div className="template-mini-profile">
      <svg className="template-mini-portrait" viewBox="0 0 48 48" fill="none">
        <rect width="48" height="48" rx="24" fill="currentColor" opacity=".12" />
        <circle cx="24" cy="18" r="8" fill="currentColor" opacity=".5" />
        <path d="M9 44v-4c0-8 6-13 15-13s15 5 15 13v4" fill="currentColor" opacity=".5" />
      </svg>
      <strong>{name || '你的姓名'}</strong>
      <span>产品设计师 / PRODUCT DESIGNER</span>
      <small>✉ hello@example.com</small>
    </div>
    <div className="template-mini-content">
      {['个人简介', '工作经历', '教育背景', '专业技能'].map((label, index) => (
        <div className="template-mini-section" key={label}>
          <b>{label}</b>
          <strong>{index === 1 ? '设计团队 · 产品设计师' : index === 2 ? '设计学院 · 学士' : ''}</strong>
          <i /><i /><i className="short" />
        </div>
      ))}
    </div>
  </div>
);

const ResumeTemplatePanel = ({
  document,
  previewTemplateId,
  onPreview,
  onSelect,
  onClose,
}: ResumeTemplatePanelProps) => {
  const [applyingTemplateId, setApplyingTemplateId] = useState<ResumeTemplateId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectTemplate = async (templateId: ResumeTemplateId) => {
    if (templateId === document.templateId || applyingTemplateId) return;
    onPreview(templateId);
    setApplyingTemplateId(templateId);
    setError(null);
    try {
      await onSelect(templateId);
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : '切换模板失败');
    } finally {
      setApplyingTemplateId(null);
    }
  };

  return (
    <aside className="resume-template-panel" aria-label="选择简历模板">
      <div className="resume-template-panel-header">
        <div>
          <span>Templates</span>
          <h2>选择简历模板</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="关闭模板面板">
          <X size={18} />
        </button>
      </div>

      <p className="resume-template-panel-intro">
        选择版式后自动保存，保留当前内容和章节顺序。
      </p>

      <div className="resume-template-grid">
        {(Object.keys(RESUME_TEMPLATES) as ResumeTemplateId[]).map((templateId) => {
          const template = RESUME_TEMPLATES[templateId];
          const selected = previewTemplateId === template.id;
          return (
            <button
              type="button"
              key={template.id}
              className={`resume-template-card${selected ? ' selected' : ''}`}
              onClick={() => void selectTemplate(template.id)}
              disabled={Boolean(applyingTemplateId)}
              aria-pressed={selected}
            >
              <TemplateThumbnail templateId={template.id} name={document.basics?.name} />
              <div className="resume-template-card-copy">
                <div>
                  <strong>{template.shortName}</strong>
                  {selected && <Check size={15} aria-label="当前模板" />}
                </div>
                <span>{template.badge}</span>
                <p>{template.description}</p>
                {applyingTemplateId === template.id && <small>正在保存...</small>}
              </div>
            </button>
          );
        })}
      </div>

      {error && <p className="resume-tool-error resume-template-error">{error}</p>}
    </aside>
  );
};

export default ResumeTemplatePanel;
