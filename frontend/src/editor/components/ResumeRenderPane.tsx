import { createContext, Fragment, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Award, BookOpen, Briefcase, Calendar, Camera, FilePlus2, Flag, FolderKanban, Github, GraduationCap, Heart, HeartHandshake, ImagePlus, Languages, Link2, Mail, MapPin, Phone, Plus, Sparkles, Trash2, User, Users, Wrench } from 'lucide-react';
import type { ResumeBasics, ResumeDocument, ResumeInlineMark, ResumePatch, ResumeProfileExtra, ResumeSectionItem, ResumeSectionKey } from '../types';
import { paginateResumeFlow } from '../resumePagination';
import { RESUME_LAYOUT_STYLE } from '../resumeLayout';
import { getResumeTemplate, getSectionLabel, normalizeSectionOrder } from '../resumeTemplates';
import { jsonPointerKey, normalizeBoldMarks } from '../inlineFormatting';
import ResumeSectionLibraryModal from './ResumeSectionLibraryModal';

export interface InlineTextSelection {
  path: string;
  start: number;
  end: number;
  text: string;
  marks: ResumeInlineMark[];
}

interface ResumeRenderPaneProps {
  document: ResumeDocument | null;
  onUpdate: (patches: ResumePatch[]) => Promise<void>;
  onInlineSelectionChange?: (selection: InlineTextSelection | null) => void;
  onPageCountChange?: (pageCount: number) => void;
}

interface EditableTextProps {
  value?: string;
  path: string;
  onSave: (path: string, before: string, after: string) => Promise<void>;
  placeholder?: string;
  multiline?: boolean;
  className?: string;
}

type ArraySectionKey = Exclude<ResumeSectionKey, 'selfEvaluation'>;

interface ActiveEntry {
  section: ArraySectionKey;
  index: number;
}

const ResumeHeaderGlyph = () => (
  <svg className="resume-header-glyph" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="M8 22.5V11.7L16 7l8 4.7v10.8L16 27l-8-4.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="m12.1 18.5 3.9-2.3 3.9 2.3v4.6L16 25.3l-3.9-2.2v-4.6Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    <path d="M16 7v9.2M8 11.7l8 4.5 8-4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

interface InlineFormattingContextValue {
  marksFor: (path: string) => ResumeInlineMark[];
  onSelectionChange: (selection: InlineTextSelection | null) => void;
}

const InlineFormattingContext = createContext<InlineFormattingContextValue>({
  marksFor: () => [],
  onSelectionChange: () => undefined,
});

const textWidthEm = (value: string) => Array.from(value || ' ').reduce(
  (width, character) => width + (/[^\u0000-\u00ff]/.test(character) ? 1 : 0.58),
  0,
);

const renderInlineText = (value: string, marks: ResumeInlineMark[]) => {
  if (!value || marks.length === 0) return value;
  const boundaries = new Set([0, value.length]);
  marks.forEach((mark) => {
    boundaries.add(mark.start);
    boundaries.add(mark.end);
  });
  const points = Array.from(boundaries).sort((left, right) => left - right);
  return points.slice(0, -1).map((start, index) => {
    const end = points[index + 1];
    const content = value.slice(start, end);
    const bold = marks.some((mark) => mark.start <= start && mark.end >= end);
    return bold ? <strong key={`${start}-${end}`}>{content}</strong> : <Fragment key={`${start}-${end}`}>{content}</Fragment>;
  });
};

const sectionItems = (items: unknown): ResumeSectionItem[] => (
  Array.isArray(items)
    ? items.filter((item): item is ResumeSectionItem => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    : []
);

const textItems = (items: unknown): string[] => (
  Array.isArray(items)
    ? items.filter((item) => item !== null && item !== undefined).map(String)
    : []
);

const EditableText = ({
  value: rawValue,
  path,
  onSave,
  placeholder = '点击编辑',
  multiline = false,
  className = '',
}: EditableTextProps) => {
  const value = String(rawValue ?? '');
  const inlineFormatting = useContext(InlineFormattingContext);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const marks = normalizeBoldMarks(inlineFormatting.marksFor(path), value.length);

  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const cancel = () => {
    setDraft(value);
    setEditing(false);
  };

  const commit = async () => {
    if (saving) return;
    const next = draft.trim();
    if (next === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(path, value, next);
      setEditing(false);
    } catch {
      setDraft(value);
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    const sharedProps = {
      ref: inputRef as never,
      value: draft,
      disabled: saving,
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setDraft(event.target.value);
        inlineFormatting.onSelectionChange(null);
      },
      onSelect: (event: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const target = event.currentTarget;
        const start = target.selectionStart ?? 0;
        const end = target.selectionEnd ?? start;
        if (draft !== value || end <= start) {
          inlineFormatting.onSelectionChange(null);
          return;
        }
        inlineFormatting.onSelectionChange({
          path,
          start,
          end,
          text: value.slice(start, end),
          marks,
        });
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (event.key === 'Escape') cancel();
        if (!event.nativeEvent.isComposing && event.key === 'Enter' && (!multiline || event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void commit();
        }
      },
      onBlur: () => void commit(),
    };
    return (
      <span
        className={`resume-inline-editor ${className}`}
        style={!multiline ? { width: `${Math.max(4.5, textWidthEm(draft) + 1.4)}em` } : undefined}
      >
        {multiline ? (
          <textarea {...sharedProps} rows={Math.max(2, draft.split('\n').length)} />
        ) : (
          <input {...sharedProps} />
        )}
      </span>
    );
  }

  return (
    <span
      className={`resume-editable-text ${className}${value ? '' : ' empty'}`}
      data-resume-text-path={path}
      onMouseUp={(event) => {
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
          inlineFormatting.onSelectionChange(null);
          return;
        }
        const container = event.currentTarget;
        const range = selection.getRangeAt(0);
        if (!container.contains(range.startContainer) || !container.contains(range.endContainer)) return;
        const prefixRange = range.cloneRange();
        prefixRange.selectNodeContents(container);
        prefixRange.setEnd(range.startContainer, range.startOffset);
        const start = prefixRange.toString().length;
        const end = start + range.toString().length;
        if (end > start) {
          inlineFormatting.onSelectionChange({ path, start, end, text: value.slice(start, end), marks });
        }
      }}
      onClick={() => {
        if (!window.getSelection()?.isCollapsed) return;
        setEditing(true);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter') setEditing(true);
      }}
      title="点击编辑；拖动选择文字可加粗"
    >
      {value ? renderInlineText(value, marks) : placeholder}
    </span>
  );
};

const resizePhoto = (file: File): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('读取照片失败'));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error('照片格式不受支持'));
    image.onload = () => {
      const side = Math.min(image.naturalWidth, image.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = Math.min(600, side);
      const context = canvas.getContext('2d');
      if (!context) {
        reject(new Error('照片处理失败'));
        return;
      }
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    image.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
});

interface ResumePhotoProps {
  value?: string;
  fallback?: string;
  variant?: 'header' | 'sidebar';
  onSave: (value: string) => Promise<void>;
  onRemove: () => Promise<void>;
}

const ResumePhoto = ({
  value,
  fallback = '简',
  variant = 'header',
  onSave,
  onRemove,
}: ResumePhotoProps) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError('请选择 10 MB 以内的 JPG、PNG 或 WebP 照片');
      return;
    }
    setSaving(true);
    try {
      await onSave(await resizePhoto(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存照片失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  const choosePhoto = () => inputRef.current?.click();

  return (
    <div className={`resume-photo resume-photo-${variant}${value ? ' has-photo' : ''}${saving ? ' is-saving' : ''}`}>
      <button
        type="button"
        className="resume-photo-trigger"
        onClick={choosePhoto}
        disabled={saving}
        aria-label={value ? '更换个人照片' : '上传个人照片'}
        title={value ? '更换个人照片' : '上传个人照片'}
      >
        {value ? <img src={value} alt="个人照片" /> : <span className="resume-photo-fallback">{fallback}</span>}
        <span className="resume-photo-overlay"><Camera size={variant === 'sidebar' ? 15 : 17} /></span>
      </button>
      <input
        ref={inputRef}
        className="resume-photo-input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => void handleFile(event)}
        tabIndex={-1}
      />
      {!value && (
        <button type="button" className="resume-photo-upload-label" onClick={choosePhoto} disabled={saving}>
          <ImagePlus size={12} /> 上传照片
        </button>
      )}
      {value && (
        <button type="button" className="resume-photo-remove" onClick={async () => {
          setSaving(true);
          setError('');
          try { await onRemove(); } catch { setError('移除照片失败，请重试'); } finally { setSaving(false); }
        }} disabled={saving}>
          移除
        </button>
      )}
      {error && <span className="resume-photo-error" role="alert">{error}</span>}
    </div>
  );
};

const patchId = () => `manual_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const entryId = () => `entry_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

type KeyProfileField = 'gender' | 'phone' | 'email' | 'location';

const KEY_PROFILE_FIELDS: Array<{ key: KeyProfileField; label: string }> = [
  { key: 'gender', label: '性别' },
  { key: 'phone', label: '电话' },
  { key: 'email', label: '邮箱' },
  { key: 'location', label: '所在地' },
];

const EXTRA_PRESETS = ['年龄', '政治面貌', '微信', '民族'];
const LINK_PRESETS = ['个人主页'];

const MODERN_SIDEBAR_KEYS = new Set<ResumeSectionKey>([
  'skills', 'strengths', 'languages', 'awards', 'courses',
  'industryExpertise', 'interests', 'custom',
]);

const SECTION_ICONS: Partial<Record<ResumeSectionKey, typeof BookOpen>> = {
  education: GraduationCap,
  research: BookOpen,
  projects: FolderKanban,
  experiences: Briefcase,
  awards: Award,
  volunteering: HeartHandshake,
  skills: Wrench,
  languages: Languages,
  selfEvaluation: Sparkles,
  courses: BookOpen,
  strengths: Sparkles,
  interests: Heart,
  industryExpertise: Briefcase,
  custom: FolderKanban,
};

const isGithubProfileLink = (item: { label?: string; url?: string }) => {
  const label = (item.label || '').trim().toLowerCase();
  const url = (item.url || '').trim().toLowerCase();
  if (label === 'github') return true;
  return url.includes('github.com') && (!label || label === '主页');
};

const extraToken = (id: string) => `extra:${id}`;
const linkToken = (id: string) => `link:${id}`;

const extraKey = (item: ResumeProfileExtra, index: number) => (
  item.id ? extraToken(item.id) : `extra-index:${index}`
);

const defaultContactOrder = (basics: ResumeBasics): string[] => {
  const extras = Array.isArray(basics.extras) ? basics.extras : [];
  const links = (Array.isArray(basics.links) ? basics.links : []).filter((item) => !isGithubProfileLink(item));
  const age = extras
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.label === '年龄')
    .map(({ item, index }) => extraKey(item, index));
  const other = extras
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.label !== '年龄')
    .map(({ item, index }) => extraKey(item, index));
  const linkTokens = links.map((item, index) => (
    item.id ? linkToken(item.id) : `link-index:${(basics.links || []).indexOf(item) >= 0 ? (basics.links || []).indexOf(item) : index}`
  ));
  return ['gender', ...age, 'phone', 'email', 'location', ...other, ...linkTokens].filter((token) => (
    token !== 'gender' || Boolean(String(basics.gender || '').trim())
  ));
};

const resolvedContactOrder = (basics: ResumeBasics): string[] => {
  const extras = Array.isArray(basics.extras) ? basics.extras : [];
  const links = (Array.isArray(basics.links) ? basics.links : []).filter((item) => !isGithubProfileLink(item));
  const valid = new Set<string>([
    'gender', 'phone', 'email', 'location',
    ...extras.map((item, index) => extraKey(item, index)),
    ...links.map((item, index) => (item.id ? linkToken(item.id) : `link-index:${index}`)),
  ]);
  const raw = Array.isArray(basics.contactOrder) ? basics.contactOrder.filter((token) => valid.has(token)) : [];
  const order = [...raw];
  defaultContactOrder(basics).forEach((token) => {
    if (!order.includes(token)) order.push(token);
  });
  return order.filter((token) => token !== 'gender' || Boolean(String(basics.gender || '').trim()));
};

interface ResumeContactLineProps {
  basics: ResumeBasics;
  variant?: 'inline' | 'stack';
  showGithub?: boolean;
  activeIndex: number | null;
  onSelect: (index: number | null) => void;
  onSave: (path: string, before: string, after: string) => Promise<void>;
  onUpdate: (patches: ResumePatch[]) => Promise<void>;
}

const ResumeContactLine = ({
  basics,
  variant = 'inline',
  showGithub = false,
  activeIndex,
  onSelect,
  onSave,
  onUpdate,
}: ResumeContactLineProps) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState<string | null>(null);
  const [pinnedKeys, setPinnedKeys] = useState<string[]>([]);
  const menuRef = useRef<HTMLDivElement>(null);
  const extras = Array.isArray(basics.extras) ? basics.extras : [];
  const storedLinks = Array.isArray(basics.links) ? basics.links : [];
  const extraLabels = new Set(extras.map((item) => item.label));
  const linkLabels = new Set(storedLinks.filter((item) => !isGithubProfileLink(item)).map((item) => item.label));
  const storedOrder = resolvedContactOrder(basics);
  const order = pinnedKeys.includes('gender') && !storedOrder.includes('gender')
    ? ['gender', ...storedOrder]
    : storedOrder;

  const contactIcon = (label: string, key?: string) => {
    if (key === 'gender' || label === '性别') return User;
    if (key === 'phone' || label === '电话') return Phone;
    if (key === 'email' || label === '邮箱') return Mail;
    if (key === 'location' || label === '所在地' || label === '籍贯') return MapPin;
    if (label === '年龄') return Calendar;
    if (label.includes('政治')) return Flag;
    if (label === '民族') return Users;
    if (label.toLowerCase() === 'github') return Github;
    return Link2;
  };

  useEffect(() => {
    if (!menuOpen && customLabel === null) return undefined;
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setCustomLabel(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen, customLabel]);

  const orderPatch = (next: string[]): ResumePatch => (
    Array.isArray(basics.contactOrder)
      ? { id: patchId(), op: 'replace', path: '/basics/contactOrder', before: basics.contactOrder, after: next }
      : { id: patchId(), op: 'add', path: '/basics/contactOrder', value: next }
  );

  const addGender = async () => {
    setMenuOpen(false);
    setPinnedKeys((keys) => (keys.includes('gender') ? keys : [...keys, 'gender']));
    if (!storedOrder.includes('gender')) {
      await onUpdate([orderPatch(['gender', ...storedOrder])]);
    }
  };

  const addExtra = async (label: string) => {
    setMenuOpen(false);
    setCustomLabel(null);
    const id = entryId();
    await onUpdate([
      { id: patchId(), op: 'add', path: `/basics/extras/${extras.length}`, value: { id, label, value: '' } },
      orderPatch([...order, extraToken(id)]),
    ]);
  };

  const addLink = async (label: string) => {
    setMenuOpen(false);
    setCustomLabel(null);
    const id = entryId();
    await onUpdate([
      { id: patchId(), op: 'add', path: `/basics/links/${storedLinks.length}`, value: { id, label, url: '' } },
      orderPatch([...order, linkToken(id)]),
    ]);
  };

  const commitCustom = async () => {
    const label = (customLabel || '').trim();
    if (!label) {
      setCustomLabel(null);
      return;
    }
    await addExtra(label);
  };

  const moveContact = async (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= order.length) return;
    const next = [...order];
    [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
    await onUpdate([orderPatch(next)]);
    onSelect(nextIndex);
  };

  const renderToolbar = (index: number, removeButton: ReactNode) => {
    if (activeIndex !== index) return null;
    return (
      <div
        className="resume-entry-toolbar"
        role="toolbar"
        aria-label="个人信息操作"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          disabled={index === 0}
          title="前移"
          aria-label="前移"
          onClick={(event) => {
            event.stopPropagation();
            void moveContact(index, -1);
          }}
        >
          <ArrowLeft size={13} />
        </button>
        <button
          type="button"
          disabled={index === order.length - 1}
          title="后移"
          aria-label="后移"
          onClick={(event) => {
            event.stopPropagation();
            void moveContact(index, 1);
          }}
        >
          <ArrowRight size={13} />
        </button>
        {removeButton}
      </div>
    );
  };

  const selectItem = (event: React.MouseEvent<HTMLElement>, index: number) => {
    event.stopPropagation();
    onSelect(index);
  };

  const renderKeyField = (field: { key: KeyProfileField; label: string }, index: number) => {
    const value = String(basics[field.key] || '');
    const Icon = contactIcon(field.label, field.key);
    const saveField = async (path: string, before: string, after: string) => {
      if (field.key === 'gender' && !after.trim()) {
        setPinnedKeys((keys) => keys.filter((key) => key !== 'gender'));
      }
      await onSave(path, before, after);
    };
    return (
      <span
        key={field.key}
        className={`resume-contact-item${value ? '' : ' is-empty'}${activeIndex === index ? ' selected' : ''}`}
        title={field.label}
        onClick={(event) => selectItem(event, index)}
      >
        {variant === 'stack' ? <span className="resume-contact-icon"><Icon size={11} /></span> : null}
        {renderToolbar(
          index,
          value ? (
            <button
              type="button"
              className="danger"
              title={`清除${field.label}`}
              aria-label={`清除${field.label}`}
              onClick={(event) => {
                event.stopPropagation();
                if (field.key === 'gender') {
                  setPinnedKeys((keys) => keys.filter((key) => key !== 'gender'));
                }
                void saveField(`/basics/${field.key}`, value, '');
              }}
            >
              <Trash2 size={13} />
            </button>
          ) : null,
        )}
        <EditableText
          value={value}
          path={`/basics/${field.key}`}
          onSave={saveField}
          placeholder={field.label}
        />
      </span>
    );
  };

  const renderExtra = (item: ResumeProfileExtra, extraIndex: number, orderIndex: number) => {
    const value = String(item.value || '');
    return (
      <span
        key={item.id || `extra-${extraIndex}`}
        className={`resume-contact-item${value ? '' : ' is-empty'}${activeIndex === orderIndex ? ' selected' : ''}`}
        title={item.label}
        onClick={(event) => selectItem(event, orderIndex)}
      >
        {variant === 'stack' ? <span className="resume-contact-icon">{(() => { const Icon = contactIcon(item.label || ''); return <Icon size={11} />; })()}</span> : null}
        {renderToolbar(
          orderIndex,
          <button
            type="button"
            className="danger"
            title={`删除${item.label || '这项'}`}
            aria-label={`删除${item.label || '这项'}`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(null);
              void onUpdate([
                { id: patchId(), op: 'remove', path: `/basics/extras/${extraIndex}`, before: item },
                orderPatch(order.filter((token) => token !== extraKey(item, extraIndex))),
              ]);
            }}
          >
            <Trash2 size={13} />
          </button>,
        )}
        <EditableText
          value={value}
          path={`/basics/extras/${extraIndex}/value`}
          onSave={onSave}
          placeholder={item.label || '补充信息'}
        />
      </span>
    );
  };

  const renderLink = (item: { id?: string; label?: string; url?: string }, linkIndex: number, orderIndex: number) => {
    const value = String(item.url || '');
    return (
      <span
        key={item.id || `${item.label}-${linkIndex}`}
        className={`resume-contact-item${value ? '' : ' is-empty'}${activeIndex === orderIndex ? ' selected' : ''}`}
        title={item.label || '链接'}
        onClick={(event) => selectItem(event, orderIndex)}
      >
        {variant === 'stack' ? <span className="resume-contact-icon">{(() => { const Icon = contactIcon(item.label || '链接'); return <Icon size={11} />; })()}</span> : null}
        {renderToolbar(
          orderIndex,
          <button
            type="button"
            className="danger"
            title={`删除${item.label || '链接'}`}
            aria-label={`删除${item.label || '链接'}`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(null);
              void onUpdate([
                { id: patchId(), op: 'remove', path: `/basics/links/${linkIndex}`, before: item },
                orderPatch(order.filter((token) => token !== (item.id ? linkToken(item.id) : `link-index:${linkIndex}`))),
              ]);
            }}
          >
            <Trash2 size={13} />
          </button>,
        )}
        <EditableText
          value={value}
          path={`/basics/links/${linkIndex}/url`}
          onSave={onSave}
          placeholder={item.label || '链接'}
        />
      </span>
    );
  };

  const renderToken = (token: string, index: number) => {
    const keyField = KEY_PROFILE_FIELDS.find((field) => field.key === token);
    if (keyField) return renderKeyField(keyField, index);
    if (token.startsWith('extra:')) {
      const extraIndex = extras.findIndex((item) => item.id === token.slice(6));
      if (extraIndex < 0) return null;
      return renderExtra(extras[extraIndex], extraIndex, index);
    }
    if (token.startsWith('extra-index:')) {
      const extraIndex = Number(token.slice('extra-index:'.length));
      if (!extras[extraIndex]) return null;
      return renderExtra(extras[extraIndex], extraIndex, index);
    }
    if (token.startsWith('link:')) {
      const linkIndex = storedLinks.findIndex((item) => item.id === token.slice(5));
      if (linkIndex < 0) return null;
      return renderLink(storedLinks[linkIndex], linkIndex, index);
    }
    if (token.startsWith('link-index:')) {
      const linkIndex = Number(token.slice('link-index:'.length));
      const item = storedLinks[linkIndex];
      if (!item || isGithubProfileLink(item)) return null;
      return renderLink(item, linkIndex, index);
    }
    return null;
  };

  const githubItems = showGithub
    ? storedLinks
      .map((item, linkIndex) => ({ item, linkIndex }))
      .filter(({ item }) => isGithubProfileLink(item))
    : [];

  return (
    <div className={`rendered-resume-contact${variant === 'stack' ? ' is-stack' : ''}`}>
      {order.map((token, index) => renderToken(token, index))}
      {githubItems.map(({ item, linkIndex }, githubIndex) => (
        renderLink(item, linkIndex, order.length + githubIndex)
      ))}
      <div className="resume-contact-add" ref={menuRef}>
        {customLabel !== null ? (
          <input
            className="resume-contact-custom-input"
            value={customLabel}
            autoFocus
            placeholder="信息名称，如政治面貌"
            onChange={(event) => setCustomLabel(event.target.value)}
            onBlur={() => void commitCustom()}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setCustomLabel(null);
                setMenuOpen(false);
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                void commitCustom();
              }
            }}
          />
        ) : (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setMenuOpen((open) => !open);
            }}
          >
            <Plus size={12} /> 添加信息
          </button>
        )}
        {menuOpen && customLabel === null && (
          <div className="resume-contact-menu" role="menu">
            {!String(basics.gender || '').trim() && !pinnedKeys.includes('gender') && (
              <button type="button" role="menuitem" onClick={() => void addGender()}>
                性别
              </button>
            )}
            {EXTRA_PRESETS.filter((label) => !extraLabels.has(label)).map((label) => (
              <button key={label} type="button" role="menuitem" onClick={() => void addExtra(label)}>
                {label}
              </button>
            ))}
            {LINK_PRESETS.filter((label) => !linkLabels.has(label)).map((label) => (
              <button key={label} type="button" role="menuitem" onClick={() => void addLink(label)}>
                {label}
              </button>
            ))}
            <button type="button" role="menuitem" onClick={() => setCustomLabel('')}>
              自定义…
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

const createEmptyEntry = (section: ArraySectionKey): ResumeSectionItem => {
  const id = entryId();
  switch (section) {
    case 'education': return { id, school: '', major: '', degree: '', startDate: '', endDate: '', coursework: '', highlights: [] };
    case 'experiences': return { id, company: '', role: '', startDate: '', endDate: '', bullets: [] };
    case 'projects': return { id, name: '', startDate: '', endDate: '', techStack: [], bullets: [] };
    case 'research': return { id, title: '', role: '', bullets: [] };
    case 'skills': return { id, label: '', skills: [] };
    case 'awards': return { id, title: '', date: '' };
    case 'languages': return { id, name: '', level: '' };
    case 'courses': return { id, title: '', provider: '', description: '' };
    case 'strengths': return { id, title: '', description: '' };
    case 'volunteering': return { id, organization: '', role: '', startDate: '', endDate: '', bullets: [] };
    case 'interests': return { id, title: '', description: '' };
    case 'industryExpertise': return { id, label: '', level: '' };
    case 'custom': return { id, label: '', title: '', description: '' };
  }
};

const ENTRY_DRAFT_CONFIG: Record<ArraySectionKey, {
  field: keyof ResumeSectionItem;
  placeholder: string;
  addLabel: string;
}> = {
  education: { field: 'school', placeholder: '输入学校名称', addLabel: '添加教育经历' },
  experiences: { field: 'company', placeholder: '输入公司名称', addLabel: '添加实习经历' },
  projects: { field: 'name', placeholder: '输入项目名称', addLabel: '添加项目经历' },
  research: { field: 'title', placeholder: '输入科研项目名称', addLabel: '添加科研经历' },
  skills: { field: 'label', placeholder: '输入技能分类', addLabel: '添加技能分类' },
  awards: { field: 'title', placeholder: '输入奖项名称', addLabel: '添加荣誉奖项' },
  languages: { field: 'name', placeholder: '输入语言名称', addLabel: '添加语言能力' },
  courses: { field: 'title', placeholder: '输入课程名称', addLabel: '添加课程' },
  strengths: { field: 'title', placeholder: '输入优势名称', addLabel: '添加个人优势' },
  volunteering: { field: 'organization', placeholder: '输入组织名称', addLabel: '添加志愿经历' },
  interests: { field: 'title', placeholder: '输入兴趣名称', addLabel: '添加兴趣爱好' },
  industryExpertise: { field: 'label', placeholder: '输入专业领域', addLabel: '添加专业领域' },
  custom: { field: 'title', placeholder: '输入条目标题', addLabel: '添加自定义条目' },
};

const isEmptyEntry = (item: ResumeSectionItem) => Object.entries(item).every(([key, value]) => {
  if (key === 'id') return true;
  if (Array.isArray(value)) return value.length === 0;
  return value === undefined || value === null || String(value).trim() === '';
});

const AddBullet = ({ onAdd }: { onAdd: (value: string) => Promise<void> }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label="添加一条"
        title="添加一条"
      >
        <Plus size={12} />
        <span>添加一条</span>
      </button>
    );
  }

  const commit = async () => {
    if (saving) return;
    const value = draft.trim();
    if (!value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onAdd(value);
      setDraft('');
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <textarea
      className="resume-new-bullet-input"
      value={draft}
      disabled={saving}
      autoFocus
      rows={2}
      placeholder="输入这段经历的成果或职责"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setDraft('');
          setEditing(false);
        }
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          void commit();
        }
      }}
    />
  );
};

const ResumeRenderPane = ({
  document,
  onUpdate,
  onInlineSelectionChange = () => undefined,
  onPageCountChange,
}: ResumeRenderPaneProps) => {
  const stackRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [previewScale, setPreviewScale] = useState(1);
  const flowRef = useRef<HTMLDivElement>(null);
  const [pageCount, setPageCount] = useState(1);
  const [activeEntry, setActiveEntry] = useState<ActiveEntry | null>(null);
  const [activeContact, setActiveContact] = useState<number | null>(null);
  const [insertionAfter, setInsertionAfter] = useState<ResumeSectionKey | 'end' | null>(null);
  const hasDocument = Boolean(document);

  const applyPagination = useCallback(() => {
    const flow = flowRef.current;
    const stack = stackRef.current;
    const sheet = stack?.querySelector('.rendered-resume-page-sheet');
    if (!flow || !stack || !(sheet instanceof HTMLElement)) return;
    const scale = flow.getBoundingClientRect().width / flow.offsetWidth || 1;
    const pageHeight = sheet.getBoundingClientRect().height / scale;
    const gap = parseFloat(getComputedStyle(stack).rowGap) || 0;
    const nextCount = paginateResumeFlow(flow, pageHeight, gap);
    setPageCount((current) => (current === nextCount ? current : nextCount));
    onPageCountChange?.(nextCount);
  }, [onPageCountChange]);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const observer = new ResizeObserver(() => {
      setPreviewScale(Math.min(1, Math.max(0.25, (panel.clientWidth - 48) / (210 * 96 / 25.4))));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [hasDocument]);

  useLayoutEffect(() => {
    applyPagination();
  }, [applyPagination, document, previewScale]);

  useEffect(() => {
    const flow = flowRef.current;
    if (!flow) return;
    const observer = new ResizeObserver(() => applyPagination());
    observer.observe(flow);
    return () => observer.disconnect();
  }, [applyPagination, document]);

  if (!document) {
    return (
      <aside className="rendered-resume-panel">
        <div className="rendered-resume-empty">正在准备结构化简历...</div>
      </aside>
    );
  }

  const saveText = (path: string, before: string, after: string) => {
    const patches: ResumePatch[] = [{
      id: patchId(),
      op: before ? 'replace' : 'add',
      path,
      ...(before ? { before, after } : { value: after }),
    }];
    const existingMarks = document.formatting?.inline?.[path];
    if (existingMarks?.length) {
      patches.push({
        id: patchId(),
        op: 'remove',
        path: `/formatting/inline/${jsonPointerKey(path)}`,
        before: existingMarks,
      });
    }
    onInlineSelectionChange(null);
    return onUpdate(patches);
  };

  const removeAt = (path: string, before: unknown) =>
    onUpdate([{ id: patchId(), op: 'remove', path, before }]);

  const addAt = (path: string, value: unknown) =>
    onUpdate([{ id: patchId(), op: 'add', path, value }]);

  const marksFor = (path: string) => document.formatting?.inline?.[path] || [];

  const getArraySection = (section: ArraySectionKey) => sectionItems(document[section]);

  const appendEntry = async (section: ArraySectionKey) => {
    const index = getArraySection(section).length;
    await addAt(`/${section}/${index}`, createEmptyEntry(section));
    setActiveEntry({ section, index });
  };

  const moveEntry = async (section: ArraySectionKey, index: number, direction: -1 | 1) => {
    const items = getArraySection(section);
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    const nextItems = [...items];
    [nextItems[index], nextItems[nextIndex]] = [nextItems[nextIndex], nextItems[index]];
    await onUpdate([{
      id: patchId(),
      op: 'replace',
      path: `/${section}`,
      before: items,
      after: nextItems,
    }]);
    setActiveEntry({ section, index: nextIndex });
  };

  const deleteEntry = async (section: ArraySectionKey, index: number) => {
    const items = getArraySection(section);
    await removeAt(`/${section}/${index}`, items[index]);
    setActiveEntry(null);
  };

  const entryProps = (section: ArraySectionKey, index: number, draft = false) => ({
    className: `resume-entry${draft ? ' resume-entry-draft' : ''}${activeEntry?.section === section && activeEntry.index === index ? ' selected' : ''}`,
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      event.stopPropagation();
      setActiveContact(null);
      setActiveEntry({ section, index });
    },
  });

  const renderEntryToolbar = (section: ArraySectionKey, index: number) => {
    if (activeEntry?.section !== section || activeEntry.index !== index) return null;
    const itemCount = getArraySection(section).length;
    return (
      <div className="resume-entry-toolbar" role="toolbar" aria-label="条目操作">
        <button type="button" onClick={() => void moveEntry(section, index, -1)} disabled={index === 0} title="上移">
          <ArrowUp size={13} />
        </button>
        <button type="button" onClick={() => void moveEntry(section, index, 1)} disabled={index === itemCount - 1} title="下移">
          <ArrowDown size={13} />
        </button>
        <button type="button" className="danger" onClick={() => void deleteEntry(section, index)} title="删除条目">
          <Trash2 size={13} />
        </button>
      </div>
    );
  };

  const renderDraftEntry = (section: ArraySectionKey, index: number, item: ResumeSectionItem) => {
    const config = ENTRY_DRAFT_CONFIG[section];
    const value = String(item[config.field] || '');
    return (
      <div {...entryProps(section, index, true)} key={item.id}>
        <span className="resume-entry-draft-plus"><Plus size={12} /></span>
        <EditableText
          value={value}
          path={`/${section}/${index}/${String(config.field)}`}
          onSave={saveText}
          placeholder={config.placeholder}
        />
        <button
          type="button"
          className="resume-entry-draft-delete"
          onClick={(event) => {
            event.stopPropagation();
            void deleteEntry(section, index);
          }}
          aria-label="取消新增条目"
          title="取消新增条目"
        >
          <Trash2 size={12} />
        </button>
      </div>
    );
  };

  const renderSectionAddLine = (section: ArraySectionKey) => (
    <span className="resume-entry-add-line">
      <span />
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void appendEntry(section);
        }}
      >
        <Plus size={12} /> {ENTRY_DRAFT_CONFIG[section].addLabel}
      </button>
      <span />
    </span>
  );

  const addSection = async (section: ResumeSectionKey) => {
    const fullOrder = normalizeSectionOrder(document.sectionOrder, document.templateId);
    const nextOrder = fullOrder.filter((key) => key !== section);
    const anchorIndex = insertionAfter === 'end' ? nextOrder.length - 1 : insertionAfter ? nextOrder.indexOf(insertionAfter) : -1;
    nextOrder.splice(anchorIndex + 1, 0, section);
    const patches: ResumePatch[] = [];
    if (section === 'selfEvaluation') {
      patches.push({
        id: patchId(),
        op: 'add',
        path: '/selfEvaluation',
        value: '点击编辑个人评价',
      });
    } else {
      patches.push({
        id: patchId(),
        op: 'add',
        path: `/${section}/0`,
        value: createEmptyEntry(section),
      });
    }
    patches.push({
      id: patchId(),
      op: 'replace',
      path: '/sectionOrder',
      before: document.sectionOrder,
      after: nextOrder,
    });
    await onUpdate(patches);
    setInsertionAfter(null);
  };

  const renderBullets = (bullets: unknown, path: string) => {
    const values = textItems(bullets);
    return (
    <ul>
      {values.map((bullet, index) => (
        <li className="resume-editable-row" key={`${path}-${index}`}>
          <EditableText
            value={bullet}
            path={`${path}/${index}`}
            onSave={saveText}
            multiline
          />
          <button
            type="button"
            className="resume-row-action danger"
            onClick={() => void removeAt(`${path}/${index}`, bullet)}
            title="删除这一条"
          >
            <Trash2 size={12} />
          </button>
        </li>
      ))}
      <li className="resume-add-row">
        <AddBullet onAdd={(value) => addAt(`${path}/${values.length}`, value)} />
      </li>
    </ul>
    );
  };

  const basics = document.basics && typeof document.basics === 'object'
    ? document.basics
    : { name: '未命名' };
  const education = sectionItems(document.education);
  const experiences = sectionItems(document.experiences);
  const projects = sectionItems(document.projects);
  const research = sectionItems(document.research);
  const skills = sectionItems(document.skills);
  const awards = sectionItems(document.awards);
  const template = getResumeTemplate(document.templateId);
  const lineSpacing = document.formatting?.lineSpacing || 1.45;
  const sectionOrder = normalizeSectionOrder(document.sectionOrder, template.id);
  const contentScore = sectionOrder.reduce((score, key) => {
    if (key === 'selfEvaluation') return score + Math.ceil((document.selfEvaluation?.length || 0) / 80);
    return score + sectionItems(document[key]).reduce((entryScore, item) => (
      entryScore
      + 2
      + textItems(item.bullets).length
      + textItems(item.highlights).length
      + Math.ceil(textItems(item.skills).length / 3)
    ), 0);
  }, 0);
  const sparseThreshold = template.id === 'postgraduate-interview-v1' ? 28 : 15;
  const density = contentScore < sparseThreshold ? 'sparse' : contentScore > 34 ? 'dense' : 'standard';
  const isCampusSidebar = Boolean(template.sidebarSections?.length);
  const isModernSidebar = template.layout === 'sidebar' && !isCampusSidebar;
  const sidebarKeys = new Set(
    isCampusSidebar
      ? (template.sidebarSections || [])
      : isModernSidebar
        ? Array.from(MODERN_SIDEBAR_KEYS)
        : [],
  );

  const renderHeading = (sectionKey: ResumeSectionKey, heading: ReactNode) => {
    const add = sectionKey !== 'selfEvaluation' && renderSectionAddLine(sectionKey);
    const Icon = SECTION_ICONS[sectionKey];
    const supportsSectionIcons = template.id !== 'ats-classic-v1';
    if (!Icon || !supportsSectionIcons) {
      return <h2>{heading}{add}</h2>;
    }
    return (
      <h2 className="resume-section-heading">
        <span className="resume-section-icon"><Icon size={11} /></span>
        <span>{heading}</span>{add}
      </h2>
    );
  };

  const renderSection = (sectionKey: ResumeSectionKey) => {
    const heading = getSectionLabel(sectionKey, template.id);
    switch (sectionKey) {
      case 'education':
        if (education.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {education.map((item, index) => {
              if (isEmptyEntry(item)) return renderDraftEntry('education', index, item);
              return (
              <div {...entryProps('education', index)} key={item.id}>
                {renderEntryToolbar('education', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.school} path={`/education/${index}/school`} onSave={saveText} /></strong>
                  <span>
                    <EditableText value={item.startDate} path={`/education/${index}/startDate`} onSave={saveText} />
                    {' - '}
                    <EditableText value={item.endDate} path={`/education/${index}/endDate`} onSave={saveText} />
                  </span>
                </div>
                <p className="resume-inline-group">
                  <EditableText value={item.major} path={`/education/${index}/major`} placeholder="专业" onSave={saveText} />
                  <EditableText value={item.degree} path={`/education/${index}/degree`} placeholder="学位" onSave={saveText} />
                  <EditableText value={item.gpa} path={`/education/${index}/gpa`} placeholder="绩点" onSave={saveText} />
                </p>
                <p className="resume-coursework">
                  <EditableText value={item.coursework} path={`/education/${index}/coursework`} onSave={saveText} placeholder="主修课程" multiline />
                </p>
                {renderBullets(item.highlights, `/education/${index}/highlights`)}
              </div>
              );
            })}
          </section>
        );
      case 'experiences':
        if (experiences.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {experiences.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('experiences', index, item) : (
              <div {...entryProps('experiences', index)} key={item.id}>
                {renderEntryToolbar('experiences', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.company || item.name} path={`/experiences/${index}/${item.company ? 'company' : 'name'}`} onSave={saveText} /></strong>
                  <span>
                    <EditableText value={item.startDate} path={`/experiences/${index}/startDate`} onSave={saveText} />
                    {' - '}
                    <EditableText value={item.endDate} path={`/experiences/${index}/endDate`} onSave={saveText} />
                  </span>
                </div>
                <p><EditableText value={item.role} path={`/experiences/${index}/role`} onSave={saveText} placeholder="担任职位" /></p>
                {renderBullets(item.bullets, `/experiences/${index}/bullets`)}
              </div>
            ))}
          </section>
        );
      case 'projects':
        if (projects.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {projects.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('projects', index, item) : (
              <div {...entryProps('projects', index)} key={item.id}>
                {renderEntryToolbar('projects', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.name} path={`/projects/${index}/name`} onSave={saveText} /></strong>
                  <span>
                    <EditableText value={item.startDate} path={`/projects/${index}/startDate`} onSave={saveText} />
                    {' - '}
                    <EditableText value={item.endDate} path={`/projects/${index}/endDate`} onSave={saveText} />
                  </span>
                </div>
                <p><EditableText value={item.role} path={`/projects/${index}/role`} onSave={saveText} placeholder="项目角色" /></p>
                {textItems(item.techStack).length > 0 && (
                  <p className="resume-tech">
                    技术栈：
                    {textItems(item.techStack).map((technology, techIndex) => (
                      <span key={`${item.id}-tech-${techIndex}`}>
                        {techIndex > 0 && ' / '}
                        <EditableText value={technology} path={`/projects/${index}/techStack/${techIndex}`} onSave={saveText} />
                      </span>
                    ))}
                  </p>
                )}
                {renderBullets(item.bullets, `/projects/${index}/bullets`)}
              </div>
            ))}
          </section>
        );
      case 'research':
        if (research.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {research.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('research', index, item) : (
              <div {...entryProps('research', index)} key={item.id}>
                {renderEntryToolbar('research', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.title} path={`/research/${index}/title`} onSave={saveText} /></strong>
                  <span><EditableText value={item.role} path={`/research/${index}/role`} onSave={saveText} /></span>
                </div>
                {renderBullets(item.bullets, `/research/${index}/bullets`)}
              </div>
            ))}
          </section>
        );
      case 'skills':
        if (skills.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {skills.map((group, index) => isEmptyEntry(group) ? renderDraftEntry('skills', index, group) : (
              <div {...entryProps('skills', index)} key={group.id}>
                {renderEntryToolbar('skills', index)}
                <p>
                  <strong><EditableText value={group.label} path={`/skills/${index}/label`} onSave={saveText} />：</strong>
                  <EditableText value={textItems(group.skills).join(' / ')} path={`/skills/${index}/skills`}
                    placeholder="输入技能，用顿号分隔"
                    onSave={(path, _before, after) => addAt(path, after.split(/、|，|,| +\/ +/).map(word => word.trim()).filter(Boolean))} />
                </p>
              </div>
            ))}
          </section>
        );
      case 'awards':
        if (awards.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {awards.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('awards', index, item) : (
              <div {...entryProps('awards', index)} key={item.id}>
                {renderEntryToolbar('awards', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.title} path={`/awards/${index}/title`} onSave={saveText} /></strong>
                  <span><EditableText value={item.date} path={`/awards/${index}/date`} onSave={saveText} /></span>
                </div>
              </div>
            ))}
          </section>
        );
      case 'languages': {
        const items = sectionItems(document.languages);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            <div className="resume-compact-grid">
              {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('languages', index, item) : (
                <div {...entryProps('languages', index)} key={item.id}>
                  {renderEntryToolbar('languages', index)}
                  <strong><EditableText value={item.name} path={`/languages/${index}/name`} onSave={saveText} placeholder="语言名称" /></strong>
                  <p><EditableText value={item.level} path={`/languages/${index}/level`} onSave={saveText} placeholder="熟练程度" /></p>
                </div>
              ))}
            </div>
          </section>
        );
      }
      case 'courses': {
        const items = sectionItems(document.courses);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            <div className="resume-card-grid">
              {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('courses', index, item) : (
                <div {...entryProps('courses', index)} key={item.id}>
                  {renderEntryToolbar('courses', index)}
                  <strong><EditableText value={item.title} path={`/courses/${index}/title`} onSave={saveText} placeholder="课程名称" /></strong>
                  <p><EditableText value={item.provider} path={`/courses/${index}/provider`} onSave={saveText} placeholder="培训机构" /></p>
                  <p><EditableText value={item.description} path={`/courses/${index}/description`} onSave={saveText} placeholder="课程内容" multiline /></p>
                </div>
              ))}
            </div>
          </section>
        );
      }
      case 'strengths':
      case 'interests': {
        const items = sectionItems(document[sectionKey]);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            <div className="resume-card-grid">
              {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry(sectionKey, index, item) : (
                <div {...entryProps(sectionKey, index)} key={item.id}>
                  {renderEntryToolbar(sectionKey, index)}
                  <strong><EditableText value={item.title} path={`/${sectionKey}/${index}/title`} onSave={saveText} placeholder={sectionKey === 'strengths' ? '优势名称' : '兴趣名称'} /></strong>
                  <p><EditableText value={item.description} path={`/${sectionKey}/${index}/description`} onSave={saveText} placeholder="点击补充描述" multiline /></p>
                </div>
              ))}
            </div>
          </section>
        );
      }
      case 'volunteering': {
        const items = sectionItems(document.volunteering);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('volunteering', index, item) : (
              <div {...entryProps('volunteering', index)} key={item.id}>
                {renderEntryToolbar('volunteering', index)}
                <div className="resume-entry-head">
                  <strong><EditableText value={item.organization} path={`/volunteering/${index}/organization`} onSave={saveText} placeholder="组织名称" /></strong>
                  <span>
                    <EditableText value={item.startDate} path={`/volunteering/${index}/startDate`} onSave={saveText} />
                    {' - '}
                    <EditableText value={item.endDate} path={`/volunteering/${index}/endDate`} onSave={saveText} />
                  </span>
                </div>
                <p><EditableText value={item.role} path={`/volunteering/${index}/role`} onSave={saveText} placeholder="担任角色" /></p>
                {renderBullets(item.bullets, `/volunteering/${index}/bullets`)}
              </div>
            ))}
          </section>
        );
      }
      case 'industryExpertise': {
        const items = sectionItems(document.industryExpertise);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            <div className="resume-expertise-grid">
              {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('industryExpertise', index, item) : (
                <div {...entryProps('industryExpertise', index)} key={item.id}>
                  {renderEntryToolbar('industryExpertise', index)}
                  <strong><EditableText value={item.label} path={`/industryExpertise/${index}/label`} onSave={saveText} placeholder="专业领域" /></strong>
                  <div className="resume-expertise-meter"><i /><i /><i /><i /><i /></div>
                  <small><EditableText value={item.level} path={`/industryExpertise/${index}/level`} onSave={saveText} placeholder="熟练程度" /></small>
                </div>
              ))}
            </div>
          </section>
        );
      }
      case 'custom': {
        const items = sectionItems(document.custom);
        if (items.length === 0) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading('custom', <EditableText value={items[0]?.label} path="/custom/0/label" onSave={saveText} placeholder="自定义模块" />)}
            {items.map((item, index) => isEmptyEntry(item) ? renderDraftEntry('custom', index, item) : (
              <div {...entryProps('custom', index)} key={item.id}>
                {renderEntryToolbar('custom', index)}
                <strong><EditableText value={item.title} path={`/custom/${index}/title`} onSave={saveText} placeholder="条目标题" /></strong>
                <p><EditableText value={item.description} path={`/custom/${index}/description`} onSave={saveText} placeholder="点击编辑内容" multiline /></p>
              </div>
            ))}
          </section>
        );
      }
      case 'selfEvaluation':
        if (!document.selfEvaluation) return null;
        return (
          <section key={sectionKey} data-section={sectionKey}>
            {renderHeading(sectionKey, heading)}
            <p><EditableText value={document.selfEvaluation} path="/selfEvaluation" onSave={saveText} multiline /></p>
          </section>
        );
      default:
        return null;
    }
  };

  const renderSectionWithDivider = (sectionKey: ResumeSectionKey) => {
    const renderedSection = renderSection(sectionKey);
    if (!renderedSection) return null;
    return (
      <Fragment key={sectionKey}>
        {renderedSection}
        <div className="resume-new-section-divider">
          <span />
          <button type="button" onClick={(event) => {
            event.stopPropagation();
            setInsertionAfter(sectionKey);
          }}>
            <FilePlus2 size={14} /> 新增模块
          </button>
          <span />
        </div>
      </Fragment>
    );
  };

  const contactLine = (
    <ResumeContactLine
      basics={basics}
      variant={isCampusSidebar ? 'stack' : 'inline'}
      showGithub={isCampusSidebar}
      activeIndex={activeContact}
      onSelect={(index) => {
        setActiveEntry(null);
        setActiveContact(index);
      }}
      onSave={saveText}
      onUpdate={onUpdate}
    />
  );

  const targetRole = document.goal
    ? document.goal.target_role?.trim() || ''
    : document.targetRole?.trim() || '';
  const targetContext = [document.goal?.target_organization, document.goal?.research_direction]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' · ');

  const header = (
    <header className={`rendered-resume-header${basics.photo ? ' with-photo' : ''}`}>
      {!isCampusSidebar && <ResumePhoto value={basics.photo} fallback={(basics.name || '简').slice(0, 1)}
        onSave={(photo) => saveText('/basics/photo', basics.photo || '', photo)}
        onRemove={() => removeAt('/basics/photo', basics.photo)} />}
      {!isCampusSidebar && (
        <div className="resume-header-topline">
          <span className="resume-header-mark"><ResumeHeaderGlyph /></span>
          <div className="resume-header-kicker">
            {template.shortName}
          </div>
        </div>
      )}
      <h1><EditableText value={basics.name} path="/basics/name" onSave={saveText} placeholder="姓名" /></h1>
      {(targetRole || targetContext) ? (
        <div className="resume-target-direction" aria-label="求职方向">
          {targetRole ? (
            <p className="resume-target-role">
              <Flag className="resume-target-role-icon" size={13} aria-hidden="true" />
              <span className="resume-target-role-label">{document.locale === 'en-US' ? 'Target role' : '求职方向'}</span>
              <strong>{targetRole}</strong>
            </p>
          ) : null}
          {targetContext ? <p className="resume-target-context">{targetContext}</p> : null}
        </div>
      ) : null}
      {basics.headline ? (
        <p><EditableText value={basics.headline} path="/basics/headline" onSave={saveText} placeholder="意向岗位" /></p>
      ) : null}
      {!isCampusSidebar && contactLine}
    </header>
  );

  return (
    <InlineFormattingContext.Provider value={{ marksFor, onSelectionChange: onInlineSelectionChange }}>
    <aside ref={panelRef} className="rendered-resume-panel">
      <button className="oc-add-section" type="button" onClick={() => setInsertionAfter('end')}>
        <FilePlus2 size={15} /> 新增模块
      </button>
      {pageCount > 1 && (
        <div className="rendered-resume-overflow-banner" role="status">
          {template.id === 'senior-dense-v1' && pageCount <= 2
            ? '当前为两页，适合经历较多的候选人'
            : `当前共 ${pageCount} 页，可使用「压缩到一页」精简`}
        </div>
      )}
      <div
        ref={stackRef}
        className="rendered-resume-stack"
        style={{
          ...RESUME_LAYOUT_STYLE,
          zoom: previewScale,
          '--resume-body-line-height': String(lineSpacing),
          '--resume-content-line-height': String(lineSpacing),
        } as CSSProperties}
      >
        {Array.from({ length: pageCount }, (_, pageIndex) => (
          <div
            key={pageIndex}
            className={`rendered-resume-page-sheet resume-template-${template.id}`}
            data-page-label={pageCount > 1 ? `${pageIndex + 1} / ${pageCount}` : undefined}
          />
        ))}
        <div
          ref={flowRef}
          data-resume-print-root="true"
          style={document.formatting?.accentColor ? { '--cv-ink': document.formatting.accentColor } as CSSProperties : undefined}
          className={`rendered-resume-page rendered-resume-flow resume-template-${template.id} resume-density-${density}`}
          onClick={() => {
            setActiveEntry(null);
            setActiveContact(null);
          }}
        >
          {isCampusSidebar ? (
            <>
              <aside className="resume-sidebar">
                <ResumePhoto value={basics.photo} fallback={(basics.name || '简').slice(0, 1)} variant="sidebar"
                  onSave={(photo) => saveText('/basics/photo', basics.photo || '', photo)}
                  onRemove={() => removeAt('/basics/photo', basics.photo)} />
                {contactLine}
                {sectionOrder.filter((key) => sidebarKeys.has(key)).map((sectionKey) => renderSection(sectionKey))}
              </aside>
              <div className="resume-main">
                {header}
                {sectionOrder.filter((key) => !sidebarKeys.has(key)).map(renderSectionWithDivider)}
              </div>
            </>
          ) : isModernSidebar ? (
            <div className="resume-sidebar-layout">
              <aside className="resume-document-sidebar">
                {header}
                {sectionOrder.filter((key) => sidebarKeys.has(key)).map((sectionKey) => renderSection(sectionKey))}
              </aside>
              <main className="resume-document-main">
                {sectionOrder.filter((key) => !sidebarKeys.has(key)).map(renderSectionWithDivider)}
              </main>
            </div>
          ) : (
            <>
              {header}
              {sectionOrder.map(renderSectionWithDivider)}
            </>
          )}
        </div>
      </div>
      {insertionAfter && (
        <ResumeSectionLibraryModal
          document={document}
          onAdd={addSection}
          onClose={() => setInsertionAfter(null)}
        />
      )}
    </aside>
    </InlineFormattingContext.Provider>
  );
};

export default ResumeRenderPane;
