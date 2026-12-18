import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { ClarifyingQuestion } from '../types';

interface ClarifyingQuestionCardProps {
  questions: ClarifyingQuestion[];
  disabled?: boolean;
  answered?: boolean;
  onSubmit: (message: string) => void;
}

interface DraftAnswer {
  optionId: string | null;
  otherText: string;
}

const OTHER_LIMIT = 500;
const emptyDraft = (): DraftAnswer => ({ optionId: null, otherText: '' });

const formatAnswers = (questions: ClarifyingQuestion[], drafts: DraftAnswer[]) => {
  const lines = ['我的选择：'];
  questions.forEach((question, index) => {
    const draft = drafts[index] || emptyDraft();
    const option = question.options.find((item) => item.id === draft.optionId);
    const otherText = draft.otherText.trim();
    let answer = option ? option.label : '';
    if (option?.description) {
      answer = `${answer}（${option.description}）`;
    }
    if (otherText) {
      answer = answer ? `${answer}；补充：${otherText}` : `其他：${otherText}`;
    }
    if (!answer) return;
    lines.push(`${index + 1}. ${question.title} → ${answer}`);
  });
  return lines.join('\n');
};

const ClarifyingQuestionCard = ({
  questions,
  disabled = false,
  answered = false,
  onSubmit,
}: ClarifyingQuestionCardProps) => {
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<DraftAnswer[]>(() => questions.map(() => emptyDraft()));
  const [otherOpen, setOtherOpen] = useState<boolean[]>(() => questions.map(() => false));
  const [submitted, setSubmitted] = useState(false);

  const locked = disabled || answered || submitted;
  const current = questions[step];
  const draft = drafts[step] || emptyDraft();
  const isLast = step >= questions.length - 1;
  const isSingle = questions.length === 1;
  const showingOther = Boolean((otherOpen[step] || draft.otherText) && current?.allow_other);
  const canAdvance = Boolean(draft.optionId || draft.otherText.trim());
  const showSubmit = !isSingle || showingOther;

  const stepLabel = useMemo(() => {
    if (questions.length <= 1) return null;
    return `${step + 1} / ${questions.length}`;
  }, [questions.length, step]);

  if (!current) return null;

  const patchDraft = (nextDrafts: DraftAnswer[]) => {
    setDrafts(nextDrafts);
    return nextDrafts;
  };

  const submitDrafts = (nextDrafts: DraftAnswer[]) => {
    const message = formatAnswers(questions, nextDrafts);
    if (!message.includes('→')) return;
    setSubmitted(true);
    onSubmit(message);
  };

  const goNext = () => {
    if (!canAdvance || locked) return;
    if (!isLast) {
      setStep((value) => Math.min(value + 1, questions.length - 1));
      return;
    }
    submitDrafts(drafts);
  };

  const selectOption = (optionId: string) => {
    if (locked) return;
    const nextDrafts = drafts.map((item, index) => (
      index === step ? { optionId, otherText: '' } : item
    ));
    patchDraft(nextDrafts);
    setOtherOpen((previous) => previous.map((open, index) => (index === step ? false : open)));
    if (isSingle) {
      submitDrafts(nextDrafts);
    }
  };

  const toggleOther = () => {
    if (locked) return;
    const nextOpen = !showingOther;
    setOtherOpen((previous) => previous.map((open, index) => (index === step ? nextOpen : open)));
    if (nextOpen) {
      setDrafts((previous) => previous.map((item, index) => (
        index === step ? { optionId: null, otherText: item.otherText } : item
      )));
      return;
    }
    setDrafts((previous) => previous.map((item, index) => (
      index === step ? { ...item, otherText: '' } : item
    )));
  };

  return (
    <div className={`question-prompt-card${locked && (answered || submitted) ? ' is-answered' : ''}`}>
      <div className="question-prompt-header">
        <div>
          <div className="question-prompt-kicker">需要你选一下</div>
          <h3>{current.title}</h3>
        </div>
        {stepLabel && (
          <div className="question-prompt-stepper">
            <button
              type="button"
              onClick={() => setStep((value) => Math.max(0, value - 1))}
              disabled={locked || step === 0}
              aria-label="上一题"
            >
              <ChevronUp size={14} />
            </button>
            <span>{stepLabel}</span>
            <button
              type="button"
              onClick={() => canAdvance && setStep((value) => Math.min(questions.length - 1, value + 1))}
              disabled={locked || isLast || !canAdvance}
              aria-label="下一题"
            >
              <ChevronDown size={14} />
            </button>
          </div>
        )}
      </div>

      <div className="question-prompt-options">
        {current.options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={draft.optionId === option.id ? 'active' : ''}
            disabled={locked}
            onClick={() => selectOption(option.id)}
          >
            <span>
              <strong>
                {option.label}
                {option.recommended ? '（推荐）' : ''}
              </strong>
              {option.description && <small>{option.description}</small>}
            </span>
          </button>
        ))}
      </div>

      {current.allow_other && (
        <div className="question-prompt-other">
          <button
            type="button"
            className={`question-prompt-other-toggle${showingOther ? ' is-open' : ''}`}
            disabled={locked}
            onClick={toggleOther}
          >
            以上都不是
          </button>
          {showingOther && (
            <span>
              <textarea
                value={draft.otherText}
                maxLength={OTHER_LIMIT}
                placeholder="请输入"
                disabled={locked}
                rows={2}
                onChange={(event) => setDrafts((previous) => previous.map((item, index) => (
                  index === step ? { ...item, otherText: event.target.value } : item
                )))}
              />
              <em>{draft.otherText.length}/{OTHER_LIMIT}</em>
            </span>
          )}
        </div>
      )}

      {!locked && showSubmit && (
        <div className="question-prompt-actions">
          <button
            type="button"
            className="primary"
            disabled={!canAdvance}
            onClick={goNext}
          >
            {isLast ? '提交 ↵' : '下一步 ↵'}
          </button>
        </div>
      )}
    </div>
  );
};

export default ClarifyingQuestionCard;
