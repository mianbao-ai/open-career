import { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  AlignJustify,
  ArrowUp,
  ArrowUpDown,
  Bold,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  LayoutTemplate,
  MessageSquare,
  Redo2,
  Sparkles,
  Undo2,
} from 'lucide-react';
import ProposalReviewCard from './cards/ProposalReviewCard';
import ClarifyingQuestionCard from './components/ClarifyingQuestionCard';
import ResumeRenderPane, { type InlineTextSelection } from './components/ResumeRenderPane';
import ResumeTemplatePanel from './components/ResumeTemplatePanel';
import ResumeRearrangeModal from './components/ResumeRearrangeModal';
import ResumeGoalCard from './components/ResumeGoalCard';
import { useSession } from './session';
import { isRangeBold, jsonPointerKey, toggleBoldRange } from './inlineFormatting';
import type {
  ChangeProposal,
  ResumeGoal,
  ResumeLineSpacing,
  ResumePurpose,
  ResumeSectionKey,
  ResumeSkillId,
  ResumeTemplateId,
} from './types';
import './ResumeAssistant.css';
import './resumeDesign.css';
import './editor.css';

const getErrorMessage = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

const PURPOSE_LABELS: Record<ResumePurpose, string> = {
  graduate_reexamination: '研究生复试',
  internship: '实习申请',
  campus_recruitment: '秋招／校招',
  social_recruitment: '社招',
  other: '其他用途',
  undecided: '暂未确定方向',
};

const LINE_SPACING_OPTIONS: Array<{ value: ResumeLineSpacing; label: string; hint: string }> = [
  { value: 1.15, label: '紧凑', hint: '1.15' },
  { value: 1.3, label: '舒适', hint: '1.3' },
  { value: 1.45, label: '标准', hint: '1.45' },
  { value: 1.6, label: '宽松', hint: '1.6' },
  { value: 1.8, label: '通透', hint: '1.8' },
];

const goalSummary = (goal: ResumeGoal) => [
  PURPOSE_LABELS[goal.purpose],
  goal.target_organization,
  goal.target_role,
  goal.research_direction,
].filter(Boolean).join(' · ');

const BreadMark = () => (
  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
    <path
      d="M4.5 15V9.75C4.5 6.92 6.62 4.9 10 4.9C13.38 4.9 15.5 6.92 15.5 9.75V15H4.5Z"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M7 8.15L6.35 9.75" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
    <path d="M10 7.45L9.35 9.15" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
    <path d="M13 8.15L12.35 9.75" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
  </svg>
);

export default function Editor({sessionId, onInterview}: {sessionId: string; onInterview: () => void}) {
  const resumeAgent = useSession(sessionId);
  const [mobilePreview, setMobilePreview] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const [input, setInput] = useState('');
  const [agentActionError, setAgentActionError] = useState<string | null>(null);
  const [activeToolPanel, setActiveToolPanel] = useState<'assistant' | 'templates'>('assistant');
  const [previewTemplateId, setPreviewTemplateId] = useState<ResumeTemplateId | null>(null);
  useEffect(() => {
    if (activeToolPanel === 'templates' && resumeAgent.resumeDocument) setPreviewTemplateId(resumeAgent.resumeDocument.templateId);
  }, [activeToolPanel, resumeAgent.resumeDocument?.templateId]);
  const [showRearrange, setShowRearrange] = useState(false);
  const [isAgentCollapsed, setIsAgentCollapsed] = useState(false);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [inlineSelection, setInlineSelection] = useState<InlineTextSelection | null>(null);
  const [measuredPageCount, setMeasuredPageCount] = useState<number | null>(null);

  const confirmedGoal = resumeAgent.resumeDocument?.goal?.confirmed_at
    ? resumeAgent.resumeDocument.goal
    : null;
  const busy = resumeAgent.isSavingDocument || resumeAgent.isStreaming;
  const lastUser = resumeAgent.messages.map(m => m.role).lastIndexOf('user');
  useEffect(() => {
    const area = scrollRef.current;
    if (area && follow.current) area.scrollTop = area.scrollHeight;
  }, [resumeAgent.messages, isEditingGoal, isAgentCollapsed, activeToolPanel, mobilePreview]);

  const sendChatMessage = async (
    text: string,
    options: { skillId?: ResumeSkillId; pageCount?: number } = {},
  ) => {
    if (!confirmedGoal || !text.trim() || resumeAgent.isStreaming) return;
    follow.current = true;
    setAgentActionError(null);
    try {
      await resumeAgent.sendMessage(text, options);
    } catch {
      setInput(value => value || text.replace(/^\[直接优化模式\]/, ''));
    }
  };

  const handleSend = async () => {
    if (!input.trim()) return;
    const currentInput = input;
    setInput('');
    await sendChatMessage(currentInput);
  };

  const handleCompressOnePage = async () => {
    if (!measuredPageCount || measuredPageCount <= 1) return;
    await sendChatMessage('请将简历压缩到一页，基于当前目标和真实经历提出一组可确认的精简修改。', {
      skillId: 'compress_one_page',
      pageCount: measuredPageCount,
    });
  };

  const handleConfirmGoal = async (goal: ResumeGoal) => {
    setAgentActionError(null);
    try {
      await resumeAgent.updateGoal(goal);
      setIsEditingGoal(false);
    } catch (err: unknown) {
      setAgentActionError(getErrorMessage(err, '保存简历目标失败'));
    }
  };

  const handleAcceptProposal = async (proposal: ChangeProposal, overrides?: Record<string, string | string[]>) => {
    await resumeAgent.applyProposal(proposal, overrides);
  };

  const handleRejectProposal = async (proposal: ChangeProposal) => {
    await resumeAgent.rejectProposal(proposal);
  };

  const handleExportDocx = async () => {
    setAgentActionError(null);
    try {
      await resumeAgent.download('docx');
    } catch (err: unknown) {
      setAgentActionError(getErrorMessage(err, '导出 Word 失败'));
    }
  };

  const handleExportPdf = async () => {
    setAgentActionError(null);
    try {
      await resumeAgent.download('pdf');
    } catch (err: unknown) {
      setAgentActionError(getErrorMessage(err, '导出 PDF 失败'));
    }
  };

  const handleUndo = async () => {
    setAgentActionError(null);
    try {
      await resumeAgent.restore('undo');
    } catch (err: unknown) {
      setAgentActionError(getErrorMessage(err, '撤销失败'));
    }
  };

  const handleRedo = async () => {
    setAgentActionError(null);
    try {
      await resumeAgent.restore('redo');
    } catch (err: unknown) {
      setAgentActionError(getErrorMessage(err, '重做失败'));
    }
  };

  const handleToggleInlineBold = async () => {
    if (!inlineSelection || !resumeAgent.resumeDocument) return;
    setAgentActionError(null);
    const currentMarks = resumeAgent.resumeDocument.formatting?.inline?.[inlineSelection.path] || [];
    const nextMarks = toggleBoldRange(currentMarks, inlineSelection.start, inlineSelection.end);
    const formattingPath = `/formatting/inline/${jsonPointerKey(inlineSelection.path)}`;
    try {
      if (nextMarks.length === 0) {
        await resumeAgent.updateDocument([{
          id: `inline_bold_${Date.now()}`,
          op: 'remove',
          path: formattingPath,
          before: currentMarks,
        }]);
      } else {
        await resumeAgent.updateDocument([{
          id: `inline_bold_${Date.now()}`,
          op: currentMarks.length ? 'replace' : 'add',
          path: formattingPath,
          ...(currentMarks.length
            ? { before: currentMarks, after: nextMarks }
            : { value: nextMarks }),
        }]);
      }
      setInlineSelection(null);
      const activeEditor = document.activeElement;
      if (activeEditor instanceof HTMLInputElement || activeEditor instanceof HTMLTextAreaElement) {
        activeEditor.blur();
      }
      window.getSelection()?.removeAllRanges();
    } catch (error: unknown) {
      setAgentActionError(getErrorMessage(error, '设置文字加粗失败'));
    }
  };

  useEffect(() => {
    const handleHistoryShortcut = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) return;

      const hasCommandKey = event.metaKey || event.ctrlKey;
      if (!hasCommandKey) return;

      if (event.key.toLowerCase() === 'z' && event.shiftKey && resumeAgent.canRedo) {
        event.preventDefault();
        void handleRedo();
      } else if (event.key.toLowerCase() === 'y' && event.ctrlKey && resumeAgent.canRedo) {
        event.preventDefault();
        void handleRedo();
      } else if (event.key.toLowerCase() === 'z' && resumeAgent.canUndo) {
        event.preventDefault();
        void handleUndo();
      }
    };

    window.addEventListener('keydown', handleHistoryShortcut);
    return () => window.removeEventListener('keydown', handleHistoryShortcut);
  // The callbacks intentionally track the latest history stack.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeAgent.canRedo, resumeAgent.canUndo, resumeAgent.isSavingDocument]);

  const presentationPatchId = (name: string) =>
    `presentation_${name}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const handleOpenTemplates = () => {
    if (!resumeAgent.resumeDocument) return;
    setPreviewTemplateId(resumeAgent.resumeDocument.templateId);
    setActiveToolPanel('templates');
  };

  const handleCloseTemplates = () => {
    setPreviewTemplateId(null);
    setActiveToolPanel('assistant');
  };

  const handleSelectTemplate = async (templateId: ResumeTemplateId) => {
    const document = resumeAgent.resumeDocument;
    if (!document || templateId === document.templateId) return;
    setPreviewTemplateId(templateId);
    try {
      await resumeAgent.updateDocument([{
        id: presentationPatchId('template'),
        op: 'replace',
        path: '/templateId',
        before: document.templateId,
        after: templateId,
      }]);
    } catch (error) {
      setPreviewTemplateId(document.templateId);
      throw error;
    }
  };

  const handleApplySectionOrder = async (sectionOrder: ResumeSectionKey[]) => {
    const document = resumeAgent.resumeDocument;
    if (!document) return;
    await resumeAgent.updateDocument([{
      id: presentationPatchId('order'),
      op: 'replace',
      path: '/sectionOrder',
      before: document.sectionOrder,
      after: sectionOrder,
    }]);
  };

  const handleLineSpacingChange = async (value: ResumeLineSpacing) => {
    const document = resumeAgent.resumeDocument;
    if (!document) return;
    const currentValue = document.formatting?.lineSpacing || 1.45;
    if (currentValue === value) return;
    await resumeAgent.updateDocument([{
      id: presentationPatchId('line-spacing'),
      op: document.formatting?.lineSpacing ? 'replace' : 'add',
      path: '/formatting/lineSpacing',
      ...(document.formatting?.lineSpacing ? { before: currentValue, after: value } : { value }),
    }]);
  };

  const currentError = resumeAgent.error || agentActionError;

  const startInterview = async () => {
    try {
      await resumeAgent.flush();
      onInterview();
    } catch (reason) {
      setAgentActionError(getErrorMessage(reason, '请先保存当前编辑'));
    }
  };

  if (!resumeAgent.resumeDocument) return <div className="resume-assistant oc-loading" role="status">
    {currentError || '正在载入简历…'}
    {currentError && <button onClick={() => window.location.reload()}>重新加载</button>}
  </div>;

  return (
    <div className={'resume-assistant ' + (mobilePreview && activeToolPanel !== 'templates' ? 'show-paper' : 'show-tools')}>
      <div className="resume-assistant-container">
        {/* Main Content Area */}
        <div className="main-content">
          {currentError && (
            <div className="error-banner">
              <AlertCircle size={20} />
              <span role="alert">{currentError}</span>
              <button onClick={() => { resumeAgent.setError(''); setAgentActionError(null); }}>关闭</button>
            </div>
          )}

          <div className="chat-section">
            <div className="resume-agent-workbench">
                <div className="resume-workbench-toolbar">
                  <div className="resume-workbench-title">
                    <MessageSquare size={17} />
                    <span>{resumeAgent.isSavingDocument ? '保存中…' : '简历工作台'}<small>本机 · v{resumeAgent.resumeDocument.version}</small></span>
                  </div>
                  <div className="resume-workbench-toolbar-center">
                    <button
                      type="button"
                      className={`inline-bold-control${inlineSelection && isRangeBold(inlineSelection.marks, inlineSelection.start, inlineSelection.end) ? ' active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => void handleToggleInlineBold()}
                      disabled={!inlineSelection || resumeAgent.isSavingDocument}
                      aria-label="加粗选中文字"
                      aria-pressed={Boolean(inlineSelection && isRangeBold(inlineSelection.marks, inlineSelection.start, inlineSelection.end))}
                      title={inlineSelection ? `加粗选中文字：${inlineSelection.text}` : '请先在简历中选择文字'}
                    >
                      <Bold size={17} />
                      加粗
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUndo()}
                      disabled={!resumeAgent.canUndo || resumeAgent.isSavingDocument}
                      aria-label="撤销"
                      title="撤销（⌘/Ctrl + Z）"
                    >
                      <Undo2 size={17} />
                      撤销
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRedo()}
                      disabled={!resumeAgent.canRedo || resumeAgent.isSavingDocument}
                      aria-label="重做"
                      title="重做（⌘/Ctrl + Shift + Z）"
                    >
                      <Redo2 size={17} />
                      重做
                    </button>
                    <button type="button" onClick={() => setShowRearrange(true)} disabled={!resumeAgent.resumeDocument}>
                      <ArrowUpDown size={17} />
                      调整顺序
                    </button>
                    <button
                      type="button"
                      className={activeToolPanel === 'templates' ? 'active' : ''}
                      onClick={handleOpenTemplates}
                      disabled={!resumeAgent.resumeDocument}
                    >
                      <LayoutTemplate size={17} />
                      模板
                    </button>
                    <label className="oc-ink" title="简历主题色">配色
                      <input type="color" aria-label="简历主题色" value={resumeAgent.resumeDocument.formatting?.accentColor || '#203d4a'}
                        onChange={event => void resumeAgent.updateDocument([{id: presentationPatchId('color'), op: 'add', path: '/formatting/accentColor', value: event.target.value}])} />
                    </label>
                    <label className="resume-line-spacing-control" title="调整简历正文行距">
                      <AlignJustify size={16} aria-hidden="true" />
                      <span>行距</span>
                      <select
                        value={resumeAgent.resumeDocument?.formatting?.lineSpacing || 1.45}
                        onChange={(event) => void handleLineSpacingChange(Number(event.target.value) as ResumeLineSpacing).catch(() => {})}
                        disabled={!resumeAgent.resumeDocument || resumeAgent.isSavingDocument}
                        aria-label="调整简历行距"
                      >
                        {LINE_SPACING_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>{option.label} · {option.hint}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="resume-workbench-toolbar-end">
                    <button
                      type="button"
                      onClick={() => void handleExportPdf()}
                      disabled={resumeAgent.isLoading || resumeAgent.isSavingDocument || !resumeAgent.resumeDocument}
                    >
                      <FileText size={17} />
                      导出 PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportDocx()}
                      disabled={resumeAgent.isLoading || resumeAgent.isSavingDocument || !resumeAgent.resumeDocument}
                    >
                      <Download size={17} />
                      导出 Word
                    </button>
                    <button type="button" className="primary" onClick={startInterview} disabled={resumeAgent.isStreaming || !confirmedGoal}>
                      <MessageSquare size={16} /> 模拟面试
                    </button>
                  </div>
                </div>

                {confirmedGoal && (
                  <div className="resume-goal-context-bar">
                    <span className="resume-goal-context-icon"><BreadMark /></span>
                    <span className="resume-goal-context-label">当前目标</span>
                    <strong>{goalSummary(confirmedGoal)}</strong>
                    <button type="button" onClick={() => { follow.current = true; setIsEditingGoal(true); handleCloseTemplates(); setIsAgentCollapsed(false); setMobilePreview(false); }}>修改</button>
                  </div>
                )}

                <div className="oc-mobile-tabs">
                  <button className={mobilePreview ? 'selected' : ''} onClick={() => {handleCloseTemplates(); setMobilePreview(true)}}>编辑简历</button>
                  <button className={!mobilePreview ? 'selected' : ''} onClick={() => {handleCloseTemplates(); setIsAgentCollapsed(false); setMobilePreview(false)}}>简历顾问</button>
                </div>
                <div className="resume-workbench-body">
                {activeToolPanel === 'templates' && resumeAgent.resumeDocument && previewTemplateId ? (
                  <ResumeTemplatePanel
                    document={resumeAgent.resumeDocument}
                    previewTemplateId={previewTemplateId}
                    onPreview={setPreviewTemplateId}
                    onSelect={handleSelectTemplate}
                    onClose={handleCloseTemplates}
                  />
                ) : (
                <div className={`agent-chat-interface${isAgentCollapsed ? ' collapsed' : ''}`}>
                  {isAgentCollapsed ? (
                    <button
                      type="button"
                      className="agent-expand-button"
                      onClick={() => setIsAgentCollapsed(false)}
                      aria-label="展开简历顾问"
                      title="展开简历顾问"
                    >
                      <MessageSquare size={18} />
                      <span>顾问</span>
                      <ChevronRight size={16} />
                    </button>
                  ) : (
                  <>
                  {/* Messages */}
                  <div className="agent-messages-container" ref={scrollRef}
                    onScroll={event => { const el = event.currentTarget; follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 64; }}>
                      <div className="agent-message-list">
                        {resumeAgent.messages.map((message, index) => {
                          const laterUserReplied = index < lastUser;
                          return (
                          <div key={message.id} className={`agent-message ${message.role}`}>
                            <div className="agent-message-avatar">
                              {message.role === 'user' ? '我' : <BreadMark />}
                            </div>
                            <div className="agent-message-body">
                              <div className="agent-message-role">{message.role === 'user' ? '你' : '顾问'}</div>
                              {resumeAgent.isStreaming && index === resumeAgent.messages.length - 1 && <small role="status">正在分析…</small>}
                              {message.content && (
                                <div className="agent-message-text markdown-body">
                                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={{img: () => null}}>
                                    {message.content}
                                  </ReactMarkdown>
                                </div>
                              )}
                              {message.questions && message.questions.length > 0 && (
                                <ClarifyingQuestionCard
                                  questions={message.questions}
                                  disabled={busy}
                                  answered={laterUserReplied}
                                  onSubmit={(answer) => void sendChatMessage(answer)}
                                />
                              )}
                              {message.proposals?.map((proposal) => (
                                <ProposalReviewCard
                                  key={proposal.id}
                                  proposal={proposal}
                                  templateId={resumeAgent.resumeDocument?.templateId}
                                  onAccept={handleAcceptProposal}
                                  onReject={handleRejectProposal}
                                  disabled={busy}
                                />
                              ))}
                            </div>
                          </div>
                          );
                        })}
                        {(!confirmedGoal || isEditingGoal) && (
                          <div className="agent-message assistant goal-collection-message">
                            <div className="agent-message-avatar"><BreadMark /></div>
                            <div className="agent-message-body">
                              <div className="agent-message-role">顾问</div>
                              <ResumeGoalCard
                                initialGoal={confirmedGoal || undefined}
                                disabled={busy}
                                onSubmit={handleConfirmGoal}
                                onCancel={confirmedGoal ? () => setIsEditingGoal(false) : undefined}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                  </div>

                  {/* Input area */}
                  <div className="agent-input-area">
                    <div className="resume-skill-bar">
                      <button className="resume-skill-button" disabled={busy || !confirmedGoal || isEditingGoal}
                        onClick={() => void sendChatMessage('请对照目标岗位 JD 和当前简历，梳理匹配证据、缺失信息及优先改进项。不要修改简历。')}>诊断匹配</button>
                      <button className="resume-skill-button" disabled={busy || !confirmedGoal || isEditingGoal}
                        onClick={() => void sendChatMessage('[直接优化模式]请根据岗位 JD 生成或优化简历，突出与职位最相关的真实经历。信息不足时先向我提问，不要编造事实。请提供可以逐项采纳的修改建议。')}>按 JD 改写</button>
                      <button
                        type="button"
                        className="resume-skill-button"
                        onClick={() => void handleCompressOnePage()}
                        disabled={!confirmedGoal || isEditingGoal || !measuredPageCount || measuredPageCount <= 1 || resumeAgent.isStreaming || resumeAgent.isLoading || Boolean(previewTemplateId)}
                        title={measuredPageCount === 1 ? '当前简历已是一页' : '按当前模板生成可确认的内容精简提案'}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        压缩到一页
                      </button>
                      <span className="resume-skill-page-count">
                        {measuredPageCount ? `当前 ${measuredPageCount} 页` : '正在测量页数'}
                      </span>
                    </div>
                    <div className="agent-composer">
                      <div className="agent-input-toolbar">
                        <small>发送时会将简历、目标和对话交给配置的模型。</small>
                        <button
                          type="button"
                          className="agent-collapse-button"
                          onClick={() => setIsAgentCollapsed(true)}
                          aria-label="收起对话 Agent"
                          title="收起对话 Agent"
                        >
                          <ChevronLeft size={17} />
                        </button>
                      </div>
                      <div className="agent-input-container">
                        <textarea
                          value={input}
                          onChange={(event) => setInput(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                              event.preventDefault();
                              handleSend();
                            }
                          }}
                          placeholder={confirmedGoal ? '问问你的简历，例如：帮我优化第一段项目经历' : '请先确认这份简历的使用目标'}
                          disabled={!confirmedGoal || isEditingGoal || resumeAgent.isStreaming}
                          rows={1}
                        />
                        <button
                          type="button"
                          onClick={handleSend}
                          disabled={!confirmedGoal || isEditingGoal || !input.trim() || resumeAgent.isStreaming || resumeAgent.isLoading}
                          aria-label="发送消息"
                          title="发送消息"
                        >
                          <ArrowUp size={18} strokeWidth={2.4} />
                        </button>
                      </div>
                    </div>
                  </div>
                  </>
                  )}
                </div>
                )}

                <ResumeRenderPane
                  document={resumeAgent.resumeDocument && previewTemplateId
                    ? { ...resumeAgent.resumeDocument, templateId: previewTemplateId }
                    : resumeAgent.resumeDocument}
                  onUpdate={resumeAgent.updateDocument}
                  onInlineSelectionChange={setInlineSelection}
                  onPageCountChange={setMeasuredPageCount}
                />
                </div>

                {showRearrange && resumeAgent.resumeDocument && (
                  <ResumeRearrangeModal
                    document={resumeAgent.resumeDocument}
                    onApply={handleApplySectionOrder}
                    onClose={() => setShowRearrange(false)}
                  />
                )}
              </div>
          </div>
        </div>
      </div>

    </div>
  );
}
