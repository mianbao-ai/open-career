import { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, LockKeyhole, X } from 'lucide-react';
import type { ResumeDocument, ResumeSectionKey } from '../types';
import {
  getSectionLabel,
  hasSectionContent,
  normalizeSectionOrder,
} from '../resumeTemplates';

interface ResumeRearrangeModalProps {
  document: ResumeDocument;
  onApply: (sectionOrder: ResumeSectionKey[]) => Promise<void>;
  onClose: () => void;
}

const SortableSection = ({
  id,
  label,
  itemCount,
}: {
  id: ResumeSectionKey;
  label: string;
  itemCount: number;
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`resume-rearrange-item${isDragging ? ' dragging' : ''}`}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        minHeight: `${Math.min(110, 44 + itemCount * 12)}px`,
      }}
    >
      <button type="button" {...attributes} {...listeners} aria-label={`拖动${label}`}>
        <GripVertical size={19} />
      </button>
      <span>{label}</span>
      <small>{itemCount > 0 ? `${itemCount} 项内容` : '已填写'}</small>
    </div>
  );
};

const sectionItemCount = (document: ResumeDocument, key: ResumeSectionKey) => {
  if (key === 'selfEvaluation') return document.selfEvaluation?.trim() ? 1 : 0;
  return Array.isArray(document[key]) ? document[key].length : 0;
};

const mergeVisibleOrder = (
  fullOrder: ResumeSectionKey[],
  visibleOrder: ResumeSectionKey[],
): ResumeSectionKey[] => {
  const visibleSet = new Set(visibleOrder);
  let visibleIndex = 0;
  return fullOrder.map((key) => (
    visibleSet.has(key) ? visibleOrder[visibleIndex++] : key
  ));
};

const ResumeRearrangeModal = ({ document, onApply, onClose }: ResumeRearrangeModalProps) => {
  const fullOrder = useMemo(
    () => normalizeSectionOrder(document.sectionOrder, document.templateId),
    [document.sectionOrder, document.templateId],
  );
  const initialVisibleOrder = useMemo(
    () => fullOrder.filter((key) => hasSectionContent(document, key)),
    [document, fullOrder],
  );
  const [visibleOrder, setVisibleOrder] = useState<ResumeSectionKey[]>(initialVisibleOrder);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setVisibleOrder((current) => {
      const oldIndex = current.indexOf(active.id as ResumeSectionKey);
      const newIndex = current.indexOf(over.id as ResumeSectionKey);
      return arrayMove(current, oldIndex, newIndex);
    });
  };

  const nextFullOrder = mergeVisibleOrder(fullOrder, visibleOrder);
  const hasChanges = nextFullOrder.some((key, index) => key !== fullOrder[index]);

  const apply = async () => {
    setIsSaving(true);
    setError(null);
    try {
      await onApply(nextFullOrder);
      onClose();
    } catch (applyError) {
      setError(applyError instanceof Error ? applyError.message : '保存章节顺序失败');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="resume-rearrange-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="resume-rearrange-modal" role="dialog" aria-modal="true" aria-labelledby="rearrange-title">
        <div className="resume-rearrange-header">
          <div>
            <span>Rearrange</span>
            <h2 id="rearrange-title">按住并拖动区块来调整顺序</h2>
            <p>这里按真实内容量还原页面结构，拖动后可以直接回到简历继续编辑。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭调整顺序窗口"><X size={21} /></button>
        </div>

        <div className="resume-rearrange-page">
          <div className="resume-rearrange-page-label">第 1 页，共 1 页</div>
          <div className="resume-rearrange-locked">
            <LockKeyhole size={17} />
            <span>基本信息</span>
            <small>固定在顶部</small>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={visibleOrder} strategy={verticalListSortingStrategy}>
              <div className="resume-rearrange-list">
                {visibleOrder.map((key) => (
                  <SortableSection
                    key={key}
                    id={key}
                    label={getSectionLabel(key, document.templateId)}
                    itemCount={sectionItemCount(document, key)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
          {visibleOrder.length === 0 && (
            <p className="resume-rearrange-empty">填写简历内容后，就可以在这里调整章节顺序。</p>
          )}
        </div>

        {error && <p className="resume-tool-error">{error}</p>}
        <div className="resume-rearrange-actions">
          <button
            type="button"
            onClick={() => hasChanges ? void apply() : onClose()}
            disabled={isSaving}
          >
            {isSaving ? '正在保存...' : '继续编辑'}
          </button>
        </div>
      </section>
    </div>
  );
};

export default ResumeRearrangeModal;
