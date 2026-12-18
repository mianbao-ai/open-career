import { useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  Compass,
  GraduationCap,
  MoreHorizontal,
  UsersRound,
} from 'lucide-react';
import type { ResumeGoal, ResumePurpose } from '../types';

interface ResumeGoalCardProps {
  initialGoal?: ResumeGoal;
  disabled?: boolean;
  onSubmit: (goal: ResumeGoal) => Promise<void> | void;
  onCancel?: () => void;
}

const PURPOSE_OPTIONS: Array<{
  value: ResumePurpose;
  label: string;
  description: string;
  icon: typeof GraduationCap;
}> = [
  { value: 'graduate_reexamination', label: '研究生复试', description: '突出科研潜力与专业基础', icon: GraduationCap },
  { value: 'internship', label: '实习申请', description: '强调岗位匹配与实践能力', icon: Briefcase },
  { value: 'campus_recruitment', label: '秋招／校招', description: '面向应届生正式岗位', icon: UsersRound },
  { value: 'social_recruitment', label: '社招', description: '突出经验深度与业务结果', icon: Building2 },
  { value: 'other', label: '其他用途', description: '告诉顾问你的具体场景', icon: MoreHorizontal },
  { value: 'undecided', label: '暂时不确定', description: '让顾问先推荐适合的方向', icon: Compass },
];

const emptyGoal: ResumeGoal = { purpose: 'undecided' };

const ResumeGoalCard = ({ initialGoal, disabled, onSubmit, onCancel }: ResumeGoalCardProps) => {
  const [goal, setGoal] = useState<ResumeGoal>(initialGoal || emptyGoal);

  useEffect(() => {
    setGoal(initialGoal || emptyGoal);
  }, [initialGoal]);

  const updateField = (field: keyof ResumeGoal, value: string) => {
    setGoal((previous) => ({ ...previous, [field]: value }));
  };

  const isGraduate = goal.purpose === 'graduate_reexamination';
  const isJobGoal = ['internship', 'campus_recruitment', 'social_recruitment'].includes(goal.purpose);

  return (
    <form
      className="resume-goal-card"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit(goal);
      }}
    >
      <div className="resume-goal-card-heading">
        <span className="resume-goal-card-kicker">确认目标</span>
        <h3>这份简历准备帮你争取什么机会？</h3>
        <p>选一个主要用途，顾问后续的诊断和修改都会围绕它展开。</p>
      </div>

      <div className="resume-goal-purpose-grid">
        {PURPOSE_OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              className={goal.purpose === option.value ? 'active' : ''}
              onClick={() => setGoal({ ...goal, purpose: option.value })}
              disabled={disabled}
            >
              <Icon size={18} />
              <span>
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
            </button>
          );
        })}
      </div>

      {isGraduate && (
        <div className="resume-goal-fields">
          <label>
            <span>目标院校／学院</span>
            <input
              value={goal.target_organization || ''}
              onChange={(event) => updateField('target_organization', event.target.value)}
              placeholder="例如：南京大学计算机学院"
              disabled={disabled}
            />
          </label>
          <label>
            <span>目标专业</span>
            <input
              value={goal.target_role || ''}
              onChange={(event) => updateField('target_role', event.target.value)}
              placeholder="例如：计算机科学与技术"
              disabled={disabled}
            />
          </label>
          <label className="wide">
            <span>研究方向／导师（选填）</span>
            <input
              value={goal.research_direction || ''}
              onChange={(event) => updateField('research_direction', event.target.value)}
              placeholder="例如：自然语言处理，意向导师张老师"
              disabled={disabled}
            />
          </label>
        </div>
      )}

      {isJobGoal && (
        <div className="resume-goal-fields">
          <label>
            <span>目标岗位</span>
            <input
              value={goal.target_role || ''}
              onChange={(event) => updateField('target_role', event.target.value)}
              placeholder="例如：后端开发工程师"
              disabled={disabled}
            />
          </label>
          <label>
            <span>意向公司／行业（选填）</span>
            <input
              value={goal.target_organization || ''}
              onChange={(event) => updateField('target_organization', event.target.value)}
              placeholder="例如：互联网／字节跳动"
              disabled={disabled}
            />
          </label>
          <label className="wide">
            <span>岗位 JD（选填）</span>
            <textarea
              value={goal.job_description || ''}
              onChange={(event) => updateField('job_description', event.target.value)}
              placeholder="粘贴岗位描述，顾问会据此判断匹配度"
              rows={4}
              disabled={disabled}
            />
          </label>
        </div>
      )}

      {goal.purpose === 'other' && (
        <label className="resume-goal-other-field">
          <span>请描述具体用途</span>
          <textarea
            value={goal.additional_context || ''}
            onChange={(event) => updateField('additional_context', event.target.value)}
            placeholder="例如：申请学生会、奖学金或创业比赛"
            rows={3}
            disabled={disabled}
          />
        </label>
      )}

      {goal.purpose === 'undecided' && (
        <div className="resume-goal-undecided-note">
          顾问会先结合你的经历推荐 2～3 个适合的方向，不会直接修改简历。
        </div>
      )}

      <div className="resume-goal-card-actions">
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel} disabled={disabled}>取消</button>
        )}
        <button type="submit" className="primary" disabled={disabled}>
          {disabled ? '正在保存...' : '保存目标'}
        </button>
      </div>
    </form>
  );
};

export default ResumeGoalCard;
