import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Heart,
  HeartHandshake,
  Languages,
  LayoutTemplate,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type { ResumeDocument, ResumeSectionKey } from '../types';
import { hasSectionContent } from '../resumeTemplates';

interface ResumeSectionLibraryModalProps {
  document: ResumeDocument;
  onAdd: (section: ResumeSectionKey) => Promise<void>;
  onClose: () => void;
}

interface SectionOption {
  id: ResumeSectionKey;
  name: string;
  description: string;
  icon: typeof Award;
  preview: 'timeline' | 'list' | 'tags' | 'meter' | 'cards';
}

const SECTION_OPTIONS: SectionOption[] = [
  { id: 'selfEvaluation', name: '个人评价', description: '优势总结、求职动机和发展方向', icon: Sparkles, preview: 'list' },
  { id: 'experiences', name: '实习 / 工作经历', description: '职位、公司、时间与成果描述', icon: Briefcase, preview: 'timeline' },
  { id: 'projects', name: '项目经历', description: '项目职责、技术栈与项目成果', icon: FolderKanban, preview: 'timeline' },
  { id: 'education', name: '教育背景', description: '学校、专业、学位与课程亮点', icon: GraduationCap, preview: 'timeline' },
  { id: 'research', name: '科研经历', description: '研究课题、角色与研究产出', icon: FlaskConical, preview: 'timeline' },
  { id: 'skills', name: '专业技能', description: '按类别展示工具和能力关键词', icon: Wrench, preview: 'tags' },
  { id: 'awards', name: '荣誉奖项', description: '奖项名称、级别和获得时间', icon: Award, preview: 'list' },
  { id: 'languages', name: '语言能力', description: '语言名称与熟练程度', icon: Languages, preview: 'meter' },
  { id: 'courses', name: '培训 / 课程', description: '课程名称、机构与学习内容', icon: BookOpen, preview: 'cards' },
  { id: 'strengths', name: '个人优势', description: '突出性格优势和能力证据', icon: Sparkles, preview: 'cards' },
  { id: 'volunteering', name: '志愿经历', description: '组织、角色和社会贡献', icon: HeartHandshake, preview: 'timeline' },
  { id: 'interests', name: '兴趣爱好', description: '展示个人兴趣和长期投入', icon: Heart, preview: 'cards' },
  { id: 'industryExpertise', name: '专业领域', description: '用熟练度展示行业专长', icon: BarChart3, preview: 'meter' },
  { id: 'custom', name: '自定义模块', description: '自定义标题和内容结构', icon: LayoutTemplate, preview: 'list' },
];

const ModulePreview = ({ type }: { type: SectionOption['preview'] }) => (
  <div className={`resume-module-preview ${type}`} aria-hidden="true">
    <b />
    <div><i /><span /></div>
    <div><i /><span /></div>
    {type !== 'meter' && <div><i /><span /></div>}
  </div>
);

const ResumeSectionLibraryModal = ({ document, onAdd, onClose }: ResumeSectionLibraryModalProps) => {
  const [adding, setAdding] = useState<ResumeSectionKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !adding) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [adding, onClose]);

  const add = async (section: ResumeSectionKey) => {
    if (adding || hasSectionContent(document, section)) return;
    setAdding(section);
    setError(null);
    try {
      await onAdd(section);
      onClose();
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : '新增模块失败');
    } finally {
      setAdding(null);
    }
  };

  return (
    <div className="resume-section-library-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !adding) onClose();
    }}>
      <section className="resume-section-library" role="dialog" aria-modal="true" aria-labelledby="section-library-title">
        <button type="button" className="resume-section-library-close" onClick={onClose} disabled={Boolean(adding)} aria-label="关闭模块库">
          <X size={24} />
        </button>
        <header>
          <span>Section Library</span>
          <h2 id="section-library-title">添加一个新模块</h2>
          <p>选择提前设计好的模块，把它添加到当前简历中。</p>
        </header>

        <div className="resume-section-library-grid">
          {SECTION_OPTIONS.map((option) => {
            const Icon = option.icon;
            const added = hasSectionContent(document, option.id);
            return (
              <button
                type="button"
                key={option.id}
                className="resume-section-library-card"
                onClick={() => void add(option.id)}
                disabled={added || Boolean(adding)}
              >
                <ModulePreview type={option.preview} />
                <div className="resume-section-library-copy">
                  <span className="resume-section-library-icon"><Icon size={16} /></span>
                  <div>
                    <strong>{option.name}</strong>
                    <small>{added ? '已添加到简历' : option.description}</small>
                  </div>
                </div>
                {adding === option.id && <em>正在添加...</em>}
              </button>
            );
          })}
        </div>
        {error && <p className="resume-tool-error">{error}</p>}
      </section>
    </div>
  );
};

export default ResumeSectionLibraryModal;
