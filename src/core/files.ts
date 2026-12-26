import { L } from './i18n';
import { fileView, hiddenPath, type AgentEvent, type FileView } from './shared';

/* The files a conversation made (ADR 111), as the app names and orders them. */

export interface MadeFile {
  scopeId: string;
  path: string;
}

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** What a run made that a phone can show, documents before source. */
export function madeOf(event: AgentEvent): MadeFile[] {
  const rank = (file: MadeFile) => (fileView(file.path) === 'text' ? 1 : 0);
  return (event.changes ?? [])
    .filter((file) => file.kind !== 'deleted' && !hiddenPath(file.path) && fileView(file.path))
    .map(({ scopeId, path }) => ({ scopeId, path }))
    .sort((a, b) => rank(a) - rank(b));
}

/** What kind of file it is, or that only the computer opens it. */
export function viewName(view: FileView | undefined) {
  switch (view) {
    case 'note':
      return L('ノート', 'Note');
    case 'page':
      return L('ウェブページ', 'Web page');
    case 'table':
      return L('表', 'Table');
    case 'text':
      return L('テキスト', 'Text');
    case 'pdf':
      return 'PDF';
    case 'word':
      return 'Word';
    case 'slides':
      return L('スライド', 'Slides');
    case 'sheet':
      return L('表計算', 'Spreadsheet');
    case 'image':
      return L('画像', 'Image');
    default:
      return L('パソコンで開けます', 'Opens on the computer');
  }
}

/** Where the page that shows a file is. It gets the file from the app, and sends nothing. */
export const viewerPage = 'https://irori-ai.com/remote/view/index.html';

/**
 * What the web view may load: the viewer page, and the frames it makes for a web page, which
 * hold what the app gave it. Everything else, a page's own way out included, is refused.
 */
export function viewerMayLoad(url: string) {
  const folder = viewerPage.slice(0, viewerPage.lastIndexOf('/') + 1);
  return url.startsWith(folder) || /^(?:about:(?:blank|srcdoc)(?:$|[?#])|data:|blob:)/.test(url);
}
