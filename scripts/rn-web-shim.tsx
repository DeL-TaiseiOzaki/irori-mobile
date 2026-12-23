import React, {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';

/*
 * Minimal React Native / Expo Router / Safe Area shim used exclusively by
 * scripts/render-screens.mjs so headless Chromium can render the real
 * irori-mobile screen components without adding react-native-web.
 */

export type ColorScheme = 'light' | 'dark';

export const ThemeContext = createContext<ColorScheme>('light');
export const HeaderContext = createContext<{
  setOptions: (options: StackScreenOptions) => void;
}>({ setOptions: () => {} });
export const RouterContext = createContext<{
  params: Record<string, string>;
  push: (href: unknown) => void;
  replace: (href: unknown) => void;
  back: () => void;
  canGoBack: () => boolean;
}>({
  params: {},
  push: () => {},
  replace: () => {},
  back: () => {},
  canGoBack: () => true,
});

const InTextContext = createContext(false);

export interface StackScreenOptions {
  title?: string;
  headerLeft?: () => ReactNode;
  headerRight?: () => ReactNode;
  headerShown?: boolean;
  headerStyle?: { backgroundColor?: string };
  headerTintColor?: string;
  headerShadowVisible?: boolean;
  headerTitleStyle?: Record<string, unknown>;
  contentStyle?: Record<string, unknown>;
}

const unitless = new Set([
  'flex',
  'flexGrow',
  'flexShrink',
  'opacity',
  'zIndex',
  'fontWeight',
]);

function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flattenStyle));
  }
  if (typeof style === 'object') return style as Record<string, unknown>;
  return {};
}

function toPx(value: unknown): string | number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'number') return `${value}px`;
  return value as string;
}

function rnToCss(raw: unknown, defaults?: CSSProperties): CSSProperties {
  const s = flattenStyle(raw);
  const out: CSSProperties = { ...defaults };

  const assign = (key: keyof CSSProperties, val: unknown) => {
    if (val === undefined || val === null) return;
    if (typeof val === 'number' && !unitless.has(key as string)) {
      (out as Record<string, unknown>)[key as string] = `${val}px`;
    } else {
      (out as Record<string, unknown>)[key as string] = val;
    }
  };

  for (const [k, v] of Object.entries(s)) {
    if (v === undefined || v === null || v === false) continue;
    switch (k) {
      case 'paddingHorizontal':
        out.paddingLeft = toPx(v);
        out.paddingRight = toPx(v);
        break;
      case 'paddingVertical':
        out.paddingTop = toPx(v);
        out.paddingBottom = toPx(v);
        break;
      case 'marginHorizontal':
        out.marginLeft = toPx(v);
        out.marginRight = toPx(v);
        break;
      case 'marginVertical':
        out.marginTop = toPx(v);
        out.marginBottom = toPx(v);
        break;
      case 'borderWidth':
        out.borderStyle = 'solid';
        out.borderWidth = toPx(v);
        break;
      case 'borderTopWidth':
        out.borderTopStyle = 'solid';
        out.borderTopWidth = toPx(v);
        break;
      case 'borderRightWidth':
        out.borderRightStyle = 'solid';
        out.borderRightWidth = toPx(v);
        break;
      case 'borderBottomWidth':
        out.borderBottomStyle = 'solid';
        out.borderBottomWidth = toPx(v);
        break;
      case 'borderLeftWidth':
        out.borderLeftStyle = 'solid';
        out.borderLeftWidth = toPx(v);
        break;
      case 'borderColor':
        out.borderColor = String(v);
        break;
      case 'borderTopColor':
        out.borderTopColor = String(v);
        break;
      case 'borderRightColor':
        out.borderRightColor = String(v);
        break;
      case 'borderBottomColor':
        out.borderBottomColor = String(v);
        break;
      case 'borderLeftColor':
        out.borderLeftColor = String(v);
        break;
      case 'fontFamily':
        out.fontFamily =
          v === 'monospace'
            ? 'ui-monospace, SFMono-Regular, Menlo, Consolas, "DejaVu Sans Mono", monospace'
            : String(v);
        break;
      case 'textDecorationLine':
        out.textDecoration = String(v);
        break;
      case 'textDecorationColor':
        out.textDecorationColor = String(v);
        break;
      case 'includeFontPadding':
      case 'textAlignVertical':
      case 'elevation':
      case 'shadowColor':
      case 'shadowOffset':
      case 'shadowOpacity':
      case 'shadowRadius':
        break;
      case 'flex':
        if (typeof v === 'number') {
          if (v === 1) {
            out.flexGrow = 1;
            out.flexShrink = 1;
            out.flexBasis = '0%';
          } else {
            out.flex = v;
          }
        }
        break;
      default:
        assign(k as keyof CSSProperties, v);
    }
  }
  return out;
}

export const StyleSheet = {
  hairlineWidth: 1,
  create<T extends Record<string, unknown>>(styles: T): T {
    return styles;
  },
  flatten: flattenStyle,
};

export const View = forwardRef<
  HTMLElement,
  {
    style?: unknown;
    children?: ReactNode;
    testID?: string;
    accessibilityLabel?: string;
    accessibilityRole?: string;
    accessibilityState?: Record<string, unknown>;
    pointerEvents?: string;
  }
>(function View(props, ref) {
  const domRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => ({
    ...domRef.current!,
    measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => {
      const rect = domRef.current?.getBoundingClientRect();
      cb(rect?.left ?? 0, rect?.top ?? 0, rect?.width ?? 0, rect?.height ?? 0);
    },
  }) as unknown as HTMLElement);
  // A view in a line of text stands on its baseline, as Android places it.
  const inText = useContext(InTextContext);
  const css = rnToCss(props.style, {
    display: inText ? 'inline-block' : 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    position: 'relative',
    minWidth: 0,
    minHeight: 0,
  });
  if (props.pointerEvents) css.pointerEvents = props.pointerEvents as CSSProperties['pointerEvents'];
  return (
    <div
      ref={domRef}
      style={css}
      data-testid={props.testID}
      role={props.accessibilityRole}
      aria-label={props.accessibilityLabel}
      aria-selected={
        typeof props.accessibilityState?.selected === 'boolean'
          ? props.accessibilityState.selected
          : undefined
      }
    >
      <InTextContext.Provider value={false}>{props.children}</InTextContext.Provider>
    </div>
  );
});

export function Text(props: {
  style?: unknown;
  children?: ReactNode;
  numberOfLines?: number;
  selectable?: boolean;
  onPress?: () => void;
  accessibilityRole?: string;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const nested = useContext(InTextContext);
  const css = rnToCss(props.style, {
    boxSizing: 'border-box',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    ...(props.onPress ? { cursor: 'pointer' } : {}),
    ...(props.numberOfLines === 1
      ? {
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }
      : props.numberOfLines && props.numberOfLines > 1
        ? {
            display: '-webkit-box',
            WebkitLineClamp: props.numberOfLines,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }
        : {}),
    ...(props.selectable ? { userSelect: 'text' } : {}),
  });

  const content = <InTextContext.Provider value={true}>{props.children}</InTextContext.Provider>;
  if (nested) {
    return (
      <span
        style={css}
        onClick={props.onPress}
        role={props.accessibilityRole}
        aria-label={props.accessibilityLabel}
        data-testid={props.testID}
      >
        {content}
      </span>
    );
  }
  return (
    <div
      style={css}
      onClick={props.onPress}
      role={props.accessibilityRole}
      aria-label={props.accessibilityLabel}
      data-testid={props.testID}
    >
      {content}
    </div>
  );
}

export function Pressable(props: {
  style?: unknown | ((state: { pressed: boolean }) => unknown);
  onPress?: () => void;
  disabled?: boolean;
  children?: ReactNode | ((state: { pressed: boolean }) => ReactNode);
  accessibilityRole?: string;
  accessibilityLabel?: string;
  accessibilityState?: Record<string, unknown>;
  testID?: string;
  hitSlop?: number;
}) {
  const rawStyle =
    typeof props.style === 'function' ? props.style({ pressed: false }) : props.style;
  const css = rnToCss(rawStyle, {
    display: 'flex',
    flexDirection: 'column',
    boxSizing: 'border-box',
    cursor: props.disabled ? 'default' : 'pointer',
    background: 'transparent',
    border: 'none',
    padding: 0,
    margin: 0,
    textAlign: 'left',
    color: 'inherit',
    font: 'inherit',
  });
  const children =
    typeof props.children === 'function' ? props.children({ pressed: false }) : props.children;
  return (
    <div
      role={props.accessibilityRole ?? 'button'}
      aria-label={props.accessibilityLabel}
      aria-disabled={props.disabled || undefined}
      aria-selected={
        typeof props.accessibilityState?.selected === 'boolean'
          ? props.accessibilityState.selected
          : undefined
      }
      aria-checked={
        typeof props.accessibilityState?.checked === 'boolean'
          ? props.accessibilityState.checked
          : undefined
      }
      aria-expanded={
        typeof props.accessibilityState?.expanded === 'boolean'
          ? props.accessibilityState.expanded
          : undefined
      }
      data-testid={props.testID}
      style={css}
      onClick={() => {
        if (!props.disabled) props.onPress?.();
      }}
    >
      {children}
    </div>
  );
}

export function ScrollView(props: {
  horizontal?: boolean;
  style?: unknown;
  contentContainerStyle?: unknown;
  children?: ReactNode;
  refreshControl?: ReactNode;
  keyboardShouldPersistTaps?: string;
}) {
  const flat = flattenStyle(props.style);
  const explicitNoGrow = flat.flexGrow === 0;
  const outer = rnToCss(props.style, {
    display: 'flex',
    flexDirection: props.horizontal ? 'row' : 'column',
    overflowX: props.horizontal ? 'auto' : 'hidden',
    overflowY: props.horizontal ? 'hidden' : 'auto',
    boxSizing: 'border-box',
    minWidth: 0,
    minHeight: 0,
    ...(!props.horizontal && !explicitNoGrow
      ? { flexGrow: 1, flexShrink: 1, flexBasis: '0%' }
      : { flexShrink: 0 }),
  });
  const inner = rnToCss(props.contentContainerStyle, {
    display: 'flex',
    flexDirection: props.horizontal ? 'row' : 'column',
    boxSizing: 'border-box',
    minWidth: props.horizontal ? 'max-content' : '0',
    ...(props.horizontal ? {} : { width: '100%' }),
  });
  return (
    <div style={outer}>
      <div style={inner}>{props.children}</div>
    </div>
  );
}

export function FlatList<T>(props: {
  data: T[];
  keyExtractor: (item: T, index: number) => string;
  renderItem: (info: { item: T; index: number }) => ReactNode;
  inverted?: boolean;
  contentContainerStyle?: unknown;
  ListHeaderComponent?: ReactNode;
  ListFooterComponent?: ReactNode;
  ListEmptyComponent?: ReactNode;
  refreshControl?: ReactNode;
  accessibilityLabel?: string;
  keyboardShouldPersistTaps?: string;
}) {
  const outer: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: '0%',
    overflowY: 'auto',
    minHeight: 0,
  };
  const inner = rnToCss(props.contentContainerStyle, {
    display: 'flex',
    flexDirection: props.inverted ? 'column-reverse' : 'column',
    width: '100%',
    boxSizing: 'border-box',
    ...(props.inverted ? { flexGrow: 1, justifyContent: 'flex-start' } : {}),
  });
  return (
    <div style={outer} aria-label={props.accessibilityLabel}>
      <div style={inner}>
        {props.ListHeaderComponent}
        {props.data.length === 0
          ? props.ListEmptyComponent
          : props.data.map((item, index) => (
              <React.Fragment key={props.keyExtractor(item, index)}>
                {props.renderItem({ item, index })}
              </React.Fragment>
            ))}
        {props.ListFooterComponent}
      </div>
    </div>
  );
}

export function TextInput(props: {
  value?: string;
  onChangeText?: (text: string) => void;
  placeholder?: string;
  placeholderTextColor?: string;
  accessibilityLabel?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  style?: unknown;
  testID?: string;
}) {
  const css = rnToCss(props.style, {
    border: 'none',
    outline: 'none',
    background: 'transparent',
    resize: 'none',
    fontFamily: 'inherit',
    boxSizing: 'border-box',
    width: '100%',
  });
  if (props.multiline) {
    return (
      <textarea
        rows={1}
        value={props.value ?? ''}
        placeholder={props.placeholder}
        aria-label={props.accessibilityLabel}
        data-testid={props.testID}
        style={css}
        onChange={(e) => props.onChangeText?.(e.target.value)}
      />
    );
  }
  return (
    <input
      value={props.value ?? ''}
      placeholder={props.placeholder}
      aria-label={props.accessibilityLabel}
      data-testid={props.testID}
      style={css}
      onChange={(e) => props.onChangeText?.(e.target.value)}
    />
  );
}

export function ActivityIndicator(props: { size?: 'small' | 'large'; color?: string }) {
  const px = props.size === 'large' ? 28 : 16;
  return (
    <span
      style={{
        display: 'inline-block',
        width: `${px}px`,
        height: `${px}px`,
        borderRadius: '50%',
        border: `2px solid rgba(128,128,128,0.28)`,
        borderTopColor: props.color ?? '#474747',
        flexShrink: 0,
        marginLeft: props.size === 'small' ? '2px' : 0,
        marginRight: props.size === 'small' ? '2px' : 0,
        boxSizing: 'border-box',
      }}
    />
  );
}

export function RefreshControl() {
  return null;
}

export const Platform = { OS: 'android' as const, select: <T,>(m: { android?: T; default?: T }) => m.android ?? m.default };

export const Keyboard = {
  addListener: () => ({ remove: () => {} }),
};

export const AppState = {
  currentState: 'active' as const,
  addEventListener: () => ({ remove: () => {} }),
};

export const Linking = {
  openURL: async (url: string) => {
    console.info('[preview] Linking.openURL', url);
  },
};

export const Alert = {
  alert: () => {},
};

export function useColorScheme(): ColorScheme {
  return useContext(ThemeContext);
}

export function useSafeAreaInsets() {
  return { top: 0, bottom: 12, left: 0, right: 0 };
}

export function useLocalSearchParams<T extends Record<string, string | undefined>>(): T {
  return useContext(RouterContext).params as T;
}

export function useRouter() {
  return useContext(RouterContext);
}

export function useFocusEffect(effect: () => void | (() => void)) {
  useEffect(() => effect(), [effect]);
}

export const Stack = {
  Screen({ options }: { options?: StackScreenOptions }) {
    const header = useContext(HeaderContext);
    useEffect(() => {
      if (options) header.setOptions(options);
    });
    return null;
  },
};

export function useComputers() {
  return {
    list: [{ id: 'dev-1', name: 'My Mac', base: 'wss://relay.test/v1/device/demo', host: 'relay.test', pairedAt: '2026-12-22T00:00:00.000Z' }],
    store: {},
    reload: async () => {},
  };
}

export function useWindowDimensions() {
  return { width: window.innerWidth, height: window.innerHeight, scale: 1, fontScale: 1 };
}

export function Image(props: {
  source: { uri: string };
  style?: unknown;
  resizeMode?: 'contain' | 'cover';
  onLoad?: (event: { nativeEvent: { source: { width: number; height: number } } }) => void;
  onError?: () => void;
}) {
  return (
    <img
      src={props.source.uri}
      alt=""
      style={rnToCss(props.style, { display: 'block', objectFit: props.resizeMode })}
      onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) =>
        props.onLoad?.({ nativeEvent: { source: { width, height } } })
      }
      onError={props.onError}
    />
  );
}

export function Modal(props: { visible?: boolean; children?: ReactNode }) {
  if (!props.visible) return null;
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 10, display: 'flex', flexDirection: 'column' }}>
      {props.children}
    </div>
  );
}

/** react-native-svg's: names are its own there, but the page's here, so each drawing gets its own. */
export function SvgXml(props: { xml: string; width: number; height: number; color?: string }) {
  const id = useId().replace(/[^\w]/g, '');
  const xml = props.xml
    .replace('<svg ', '<svg width="100%" height="100%" style="display:block" ')
    .replace(/(id="|url\(#)(c\d+)/g, `$1${id}$2`);
  return (
    <div
      style={{ width: props.width, height: props.height, color: props.color }}
      dangerouslySetInnerHTML={{ __html: xml }}
    />
  );
}

/** expo-clipboard's. */
export const setStringAsync = async () => true;
