import type { CSSProperties } from 'react';
import layout from '../../../backend/features/resume_agent/resume_layout.json';

type ResumeLayoutStyle = CSSProperties & Record<`--resume-${string}`, string>;

export const RESUME_LAYOUT = layout;

export const RESUME_LAYOUT_STYLE: ResumeLayoutStyle = {
  '--resume-page-width': `${layout.page.widthMm}mm`,
  '--resume-page-height': `${layout.page.heightMm}mm`,
  '--resume-page-padding-top': `${layout.page.marginTopMm}mm`,
  '--resume-page-padding-right': `${layout.page.marginRightMm}mm`,
  '--resume-page-padding-bottom': `${layout.page.marginBottomMm}mm`,
  '--resume-page-padding-left': `${layout.page.marginLeftMm}mm`,
  '--resume-body-size': `${layout.type.bodyPt}pt`,
  '--resume-body-line-height': String(layout.type.bodyLineHeight),
};
