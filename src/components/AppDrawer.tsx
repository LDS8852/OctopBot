import {
  BackHandler,
  type GestureResponderEvent,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  type ComponentRef,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  Blocks,
  BookOpen,
  Clock,
  MessagesSquare,
  Monitor,
  Search,
  Settings,
  SquarePen,
  Users,
} from 'lucide-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { LogoHeader, MenuTokens } from '@/components/icons';
import { AgentAvatar } from '@/components/AgentAvatar';
import { IconButton } from '@/components/IconButton';
import { drawerWidth } from '@/core/adaptive-layout';
import { DrawerThreadRow } from '@/components/DrawerThreadRow';
import { EmptyState } from '@/components/ListStates';
import { PressableHighlight } from '@/components/PressableHighlight';
import { SearchField } from '@/components/SearchField';
import { UnreadBadge } from '@/components/UnreadBadge';
import type { ThreadActivity } from '@/core/chat/thread-activity';
import { useI18n } from '@/i18n/I18nProvider';
import { GlassSurface } from '@/platform/glass';
import { haptics } from '@/platform/haptics';
import { TextPrompt } from '@/platform/text-prompt';
import { countUnreadThreads } from '@/utils/count-unread';
import type { DrawerSection } from '@/utils/drawer-section';
import {
  countThreadActivity,
  filterFlatThreads,
  flattenThreads,
  sectionFlatThreads,
  type DrawerActivityFilter,
} from '@/utils/drawer-threads';
import {
  EASE_SHEET,
  continuousCorners,
  layout,
  motion,
  radius,
  typeScale,
  useTokens,
} from '@/theme';

/** A touch that travels further than this (pt) is a drag, not a tap. */
const TAP_SLOP = 10;

/**
 * Press handlers for a drawer row that only fire for a real tap.
 *
 * The panel's swipe-to-close only claims a sideways drag past 12pt, and a
 * vertical-only scroll view does not claim one at all — so without this a
 * short swipe across a row that ends inside it would count as a press and
 * navigate.
 */
function useTap(onTap: () => void) {
  const origin = useRef<{ x: number; y: number } | null>(null);
  return {
    onPressIn: (event: GestureResponderEvent) => {
      origin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
    },
    onPress: (event: GestureResponderEvent) => {
      // No origin means the press did not come from a touch (accessibility
      // activation, keyboard) — those always count.
      const from = origin.current;
      origin.current = null;
      if (
        from &&
        Math.hypot(event.nativeEvent.pageX - from.x, event.nativeEvent.pageY - from.y) > TAP_SLOP
      ) {
        return;
      }
      onTap();
    },
  };
}

export interface DrawerThread {
  threadId: string;
  /** Server title; empty when the conversation has none yet. */
  title: string;
  pinned: boolean;
  /** Server-reported unread messages; 0 = read. */
  unreadCount: number;
  /** Epoch ms of the last activity (falls back to creation); null when unknown. */
  lastActive: number | null;
  /** Reply in progress / waiting on the person / nothing to show. */
  activity: ThreadActivity;
}

export interface DrawerTaskGroup {
  name: string;
  agentId: string;
  items: DrawerThread[];
  /** True once this group's threads have been fetched. */
  threadsLoaded?: boolean;
  /** Server-side expert identity (lucide icon name + brand color). */
  iconName?: string | null;
  iconUrl?: string | null;
  color?: string | null;
  /** Expert on a peer Octop reached through a bridge link. */
  bridge?: boolean;
  bridgeConnectionName?: string;
}

/** The Today surface is removed until the server grows the APIs it needs
 *  (no entry anywhere; git history has the screen and digest). */
export type DrawerRoute =
  | DrawerSection
  | 'knowledge'
  | 'usage'
  | 'settings'
  | 'connect'
  | 'remote-desktop';

interface AppDrawerProps {
  /** Requested state; the drawer animates toward it. */
  visible: boolean;
  onClose: () => void;
  /** Fired once the close animation has finished — the parent unmounts then. */
  onDismissed: () => void;
  /** The conversation on screen behind the drawer; its row reads as current. */
  activeChat: { agentId: string; threadId: string } | null;
  onNavigate: (route: DrawerRoute) => void;
  /** Start a new conversation: the parent opens the expert picker first. */
  onNewConversation: () => void;
  /** The section on screen behind the drawer; its row reads as current. */
  section: DrawerSection | null;
  /** Signed-in account shown at the foot of the drawer (opens 我的). */
  accountName: string;
  /** Per-expert thread groups; the drawer flattens them into one task list. */
  groups: DrawerTaskGroup[];
  /** Opens an existing conversation. */
  onThreadPress: (group: DrawerTaskGroup, thread: DrawerThread) => void;
  onThreadPin: (group: DrawerTaskGroup, thread: DrawerThread) => void;
  onThreadRename: (group: DrawerTaskGroup, thread: DrawerThread, title: string) => void;
  onThreadDelete: (group: DrawerTaskGroup, thread: DrawerThread) => void;
  /** Host remote desktop — only for admins / the `desktop` permission. */
  showRemoteDesktop?: boolean;
}

/** Leftward drag (pt) past which a release closes the drawer. */
const CLOSE_DISTANCE = 96;
/** Leftward flick speed (pt/s) that closes regardless of distance. */
const CLOSE_VELOCITY = 700;

/**
 * Left drawer: scrim, panel a little wider on tablets and never the whole
 * window (see `drawerWidth`) — fixed logo, search and nav rows, then a
 * 任务 section listing every expert's conversations flat, most recently
 * active first, each row naming its expert. Grouping by expert buried the
 * recent tasks of anyone with a long roster behind collapsed headers; the
 * flat list is a switcher ordered the way people remember their work.
 * Open/close is `visible` timing; it closes on a scrim tap, a leftward
 * swipe on the panel, Android back and the VoiceOver escape gesture.
 */
export function AppDrawer({
  visible,
  onClose,
  onDismissed,
  activeChat,
  onNavigate,
  onNewConversation,
  section,
  accountName,
  groups,
  onThreadPress,
  onThreadPin,
  onThreadRename,
  onThreadDelete,
  showRemoteDesktop = false,
}: AppDrawerProps) {
  const t = useTokens();
  const { t: strings } = useI18n();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  // The panel grows by the leading inset and pads it back, so a landscape
  // cutout never sits over the rows.
  const panelWidth = drawerWidth(windowWidth, insets.left);
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);
  // Open fraction when the current drag began.
  const dragStart = useSharedValue(1);
  const [query, setQuery] = useState('');
  const [activityFilter, setActivityFilter] = useState<DrawerActivityFilter>('all');
  // Date sections are counted from when the drawer opened; it remounts on
  // every open, so the boundaries are never more than one session old.
  const [now] = useState(() => Date.now());
  const searching = query.trim().length > 0;
  const unreadTotal = countUnreadThreads(groups);
  const searchRef = useRef<ComponentRef<typeof SearchField>>(null);
  // The rename prompt lives here, not in the row: typing in it must not be
  // able to refilter the row away, and the prompt with it. The target
  // outlives `renameOpen` so the sheet keeps its content while it slides out.
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<{
    group: DrawerTaskGroup;
    thread: DrawerThread;
  } | null>(null);
  // A row's menu or prompt takes over input: the search field gives up the
  // keyboard first, or keystrokes meant for the prompt land in the query.
  const releaseSearch = () => {
    searchRef.current?.blur();
    Keyboard.dismiss();
  };
  // One flat list across experts, newest first; search and the activity
  // chips narrow it without disturbing the date sections.
  const flatThreads = useMemo(
    () => flattenThreads<DrawerTaskGroup, DrawerThread>(groups),
    [groups],
  );
  const activityCounts = useMemo(() => countThreadActivity(flatThreads), [flatThreads]);
  const shownSections = useMemo(
    () =>
      sectionFlatThreads(
        filterFlatThreads(flatThreads, query, strings.chat.newThread, activityFilter),
        now,
      ),
    [flatThreads, query, strings.chat.newThread, activityFilter, now],
  );
  // Chips earn their row only while something is live — or while a filter
  // is active, so a task finishing under the reader cannot strand them on
  // an empty list with no way back to 全部.
  const showFilters =
    activityCounts.replying > 0 || activityCounts.needsAnswer > 0 || activityFilter !== 'all';

  useEffect(() => {
    if (visible) {
      progress.set(withTiming(1, { duration: motion.sheet, easing: EASE_SHEET }));
      return;
    }
    // The search keyboard must not outlive the panel.
    Keyboard.dismiss();
    progress.set(
      withTiming(0, { duration: 240, easing: EASE_SHEET }, finished => {
        if (finished) {
          scheduleOnRN(onDismissed);
        }
      }),
    );
  }, [visible, progress, onDismissed]);

  // Android hardware back closes the drawer before it leaves the screen.
  useEffect(() => {
    if (!visible) {
      return;
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [visible, onClose]);

  // A leftward drag on the panel pulls it shut, following the finger.
  // Vertical drags fail it so the thread list keeps scrolling. Under Reduce
  // Motion the same drag fades the panel instead of moving it, and a release
  // past the threshold still closes.
  const pan = useMemo(
    () =>
      Gesture.Pan()
        // The pair is [lower bound, upper bound] — it must straddle zero.
        .activeOffsetX([-12, 12])
        .failOffsetY([-12, 12])
        .enabled(visible)
        .onStart(() => {
          'worklet';
          dragStart.set(progress.get());
        })
        .onUpdate(event => {
          'worklet';
          // Shut only: a rightward drag cannot pull the panel past open.
          const next = dragStart.get() + event.translationX / panelWidth;
          progress.set(Math.min(1, Math.max(0, next)));
        })
        .onEnd(event => {
          'worklet';
          const dragged = (dragStart.get() - progress.get()) * panelWidth;
          if (dragged > CLOSE_DISTANCE || event.velocityX < -CLOSE_VELOCITY) {
            // `visible` flips and the effect above animates the rest of the way.
            scheduleOnRN(onClose);
            return;
          }
          progress.set(withTiming(1, { duration: motion.state, easing: EASE_SHEET }));
        }),
    [dragStart, onClose, panelWidth, progress, visible],
  );

  // Scrim and panel are both driven by compositor-only props (opacity,
  // transform) off the one shared value, so they land in the same frame.
  // Never animate a layout prop here: it is committed on a different path
  // and trails the transform, which opens a seam between the two.
  // Reduce Motion keeps the fade and drops the slide (HIG: fewer/gentler).
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: progress.get(),
  }));
  const panelStyle = useAnimatedStyle(() => ({
    opacity: reduceMotion ? progress.get() : 1,
    transform: [{ translateX: reduceMotion ? 0 : -panelWidth * (1 - progress.get()) }],
  }));

  return (
    // The modal boundary holds the scrim and the panel, so VoiceOver can
    // still reach "Close menu" but nothing behind the drawer; the escape
    // gesture (two-finger Z) closes it.
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityViewIsModal={visible}
      onAccessibilityEscape={onClose}
    >
      <Animated.View style={[StyleSheet.absoluteFill, scrimStyle, { backgroundColor: t.scrim }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={strings.a11y.closeMenu}
          testID="drawer-scrim"
        />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessibilityViewIsModal
          // Under Reduce Motion the panel fades in place instead of sliding
          // off screen — an opacity-0 view still hit-tests and stays in the
          // accessibility tree, so hide it from both once closed.
          pointerEvents={visible ? 'auto' : 'none'}
          accessibilityElementsHidden={!visible}
          importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
          style={[
            styles.panel,
            {
              width: panelWidth,
            },
            panelStyle,
          ]}
        >
          <GlassSurface
            glassStyle="regular"
            style={[
              styles.panelGlass,
              {
                paddingLeft: insets.left,
                // Design's 40pt top assumes a flat status bar; clear the notch.
                paddingTop: Math.max(40, insets.top + 8),
                paddingBottom: Math.max(20, insets.bottom + 16),
              },
            ]}
            fallbackStyle={{
              backgroundColor: t.bg,
              borderRightWidth: StyleSheet.hairlineWidth,
              borderRightColor: t.borderSubtle,
            }}
          >
            {/* Fixed chrome — only the task groups below scroll. */}
            <View style={styles.logoRow}>
              <LogoHeader width={62} height={21} color={t.textBody} />
            </View>

            <View style={styles.searchWrap}>
              <SearchField
                ref={searchRef}
                value={query}
                onChangeText={setQuery}
                placeholder={strings.drawer.searchPlaceholder}
                clearLabel={strings.drawer.clearSearch}
                testID="drawer-search"
              />
            </View>

            {/* Results get the room while a query is typed; clearing it brings
            the destinations back. */}
            <View style={[styles.menuList, searching ? styles.hidden : null]}>
              <NavRow
                icon={<MessagesSquare size={20} color={t.textBody} />}
                label={strings.tabs.chat}
                accessibilityLabel={
                  unreadTotal > 0 ? strings.a11y.unreadTab(strings.tabs.chat) : undefined
                }
                badge={unreadTotal > 0 ? <UnreadBadge count={unreadTotal} /> : null}
                selected={section === 'chat'}
                testID="drawer-chat"
                onPress={() => onNavigate('chat')}
              />
              <NavRow
                icon={<Users size={20} color={t.textBody} />}
                label={strings.tabs.experts}
                selected={section === 'experts'}
                testID="drawer-experts"
                onPress={() => onNavigate('experts')}
              />
              <View style={[styles.navDivider, { backgroundColor: t.separator }]} />
              {/* Secondary destinations share one compact row so the task
              list keeps the height; labels stay, targets stay 44pt. */}
              <View style={styles.secondaryRow} testID="drawer-secondary-row">
                <SecondaryNavItem
                  icon={<Clock size={19} color={t.textBody} />}
                  label={strings.tabs.automation}
                  selected={section === 'automation'}
                  testID="drawer-automation"
                  onPress={() => onNavigate('automation')}
                />
                <SecondaryNavItem
                  icon={<BookOpen size={19} color={t.textBody} />}
                  label={strings.drawer.knowledge}
                  testID="drawer-knowledge"
                  onPress={() => onNavigate('knowledge')}
                />
                <SecondaryNavItem
                  icon={<Blocks size={19} color={t.textBody} />}
                  label={strings.drawer.connectApps}
                  testID="drawer-connect"
                  onPress={() => onNavigate('connect')}
                />
                {showRemoteDesktop ? (
                  <SecondaryNavItem
                    icon={<Monitor size={19} color={t.textBody} />}
                    label={strings.drawer.remoteDesktop}
                    testID="drawer-remote-desktop"
                    onPress={() => onNavigate('remote-desktop')}
                  />
                ) : null}
                <SecondaryNavItem
                  icon={<MenuTokens width={19} height={19} color={t.textBody} />}
                  label={strings.drawer.tokensShort}
                  accessibilityLabel={strings.drawer.tokens}
                  testID="drawer-tokens"
                  onPress={() => onNavigate('usage')}
                />
              </View>
            </View>

            <View style={styles.tasksSection} testID="drawer-tasks">
              <NewConversationButton
                label={strings.drawer.newConversation}
                onPress={onNewConversation}
              />
              <View style={styles.tasksHeader}>
                <Text
                  accessibilityRole="header"
                  style={[styles.tasksTitle, { color: t.textTertiary }]}
                >
                  {strings.drawer.tasks}
                </Text>
              </View>
              {showFilters ? (
                <View style={styles.filterRow}>
                  <FilterChip
                    label={strings.drawer.filters.all}
                    selected={activityFilter === 'all'}
                    testID="drawer-filter-all"
                    onPress={() => setActivityFilter('all')}
                  />
                  <FilterChip
                    label={`${strings.drawer.filters.replying} ${activityCounts.replying}`}
                    selected={activityFilter === 'replying'}
                    testID="drawer-filter-replying"
                    onPress={() => setActivityFilter('replying')}
                  />
                  <FilterChip
                    label={`${strings.drawer.filters.needsAnswer} ${activityCounts.needsAnswer}`}
                    selected={activityFilter === 'needsAnswer'}
                    testID="drawer-filter-needs-answer"
                    onPress={() => setActivityFilter('needsAnswer')}
                  />
                </View>
              ) : null}

              <ScrollView
                style={styles.tasksScroll}
                // Content width follows the scroll view; the list locks to
                // the vertical axis so a sideways drag cannot move it.
                alwaysBounceHorizontal={false}
                directionalLockEnabled
                overScrollMode="never"
                contentContainerStyle={styles.tasksScrollContent}
                showsVerticalScrollIndicator={false}
                showsHorizontalScrollIndicator={false}
                // Scrolling the results puts the search keyboard away; a tap
                // on a row still lands while it is up.
                keyboardDismissMode="on-drag"
                keyboardShouldPersistTaps="handled"
              >
                {shownSections.map(({ section: dateSection, items }) => (
                  <Fragment key={dateSection}>
                    <Text
                      accessibilityRole="header"
                      style={[styles.sectionLabel, { color: t.textTertiary }]}
                      numberOfLines={1}
                    >
                      {strings.drawer.sections[dateSection]}
                    </Text>
                    {items.map(({ group, thread }) => {
                      const title = thread.title || strings.chat.newThread;
                      return (
                        <DrawerThreadRow
                          key={`${group.agentId}\n${thread.threadId}`}
                          group={group}
                          thread={thread}
                          title={title}
                          now={now}
                          active={
                            activeChat?.agentId === group.agentId &&
                            activeChat?.threadId === thread.threadId
                          }
                          onOpen={() => onThreadPress(group, { ...thread, title })}
                          onPin={() => onThreadPin(group, thread)}
                          onRename={() => {
                            releaseSearch();
                            setRenameTarget({ group, thread });
                            setRenameOpen(true);
                          }}
                          onDelete={() => onThreadDelete(group, thread)}
                          onActionsOpen={releaseSearch}
                        />
                      );
                    })}
                  </Fragment>
                ))}
                {shownSections.length === 0 ? (
                  <View testID="drawer-search-empty">
                    <EmptyState
                      icon={<Search size={22} color={t.textTertiary} />}
                      title={
                        flatThreads.length === 0 ? strings.drawer.noTasks : strings.drawer.noResults
                      }
                      hint={
                        flatThreads.length === 0
                          ? strings.drawer.noTasksHint
                          : strings.drawer.noResultsHint
                      }
                      inline
                    />
                  </View>
                ) : null}
              </ScrollView>
            </View>

            <View style={[styles.footer, { borderTopColor: t.separator }]}>
              <AccountRow
                name={accountName}
                label={strings.tabs.me}
                selected={section === 'me'}
                onPress={() => onNavigate('me')}
              />
              <IconButton
                label={strings.drawer.settings}
                testID="drawer-settings"
                onPress={() => onNavigate('settings')}
              >
                <Settings size={22} color={t.textSecondary} />
              </IconButton>
            </View>
          </GlassSurface>
        </Animated.View>
      </GestureDetector>

      <TextPrompt
        visible={renameOpen}
        title={strings.drawer.renameTitle}
        // An untitled thread starts empty rather than with the placeholder.
        defaultValue={renameTarget?.thread.title ?? ''}
        placeholder={renameTarget?.thread.title || strings.chat.newThread}
        submitLabel={strings.drawer.renameSave}
        cancelLabel={strings.common.cancel}
        dismissLabel={strings.a11y.closeSheet}
        onSubmit={next => {
          if (renameTarget && next !== renameTarget.thread.title) {
            onThreadRename(renameTarget.group, renameTarget.thread, next);
          }
        }}
        onClose={() => setRenameOpen(false)}
        testID="thread-rename"
      />
    </View>
  );
}

/** The one filled action in the drawer: pick an expert, start talking. */
function NewConversationButton({ label, onPress }: { label: string; onPress: () => void }) {
  const t = useTokens();
  const tap = useTap(onPress);
  return (
    <PressableHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="drawer-new-conversation"
      highlightInset="flush"
      highlightRadius={radius.card}
      style={[styles.newConversation, { backgroundColor: t.accent }]}
      {...tap}
    >
      <SquarePen size={18} color={t.textInverse} />
      <Text style={[styles.newConversationLabel, { color: t.textInverse }]} numberOfLines={1}>
        {label}
      </Text>
    </PressableHighlight>
  );
}

/** Activity filter chip; the counts ride in the label (执行中 2). */
function FilterChip({
  label,
  selected,
  testID,
  onPress,
}: {
  label: string;
  selected: boolean;
  testID: string;
  onPress: () => void;
}) {
  const t = useTokens();
  const tap = useTap(() => {
    haptics.selection();
    onPress();
  });
  return (
    <PressableHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      testID={testID}
      highlightInset="flush"
      highlightRadius={radius.card}
      style={[styles.filterChip, { backgroundColor: selected ? t.accent : t.overlaySubtle }]}
      {...tap}
    >
      <Text
        style={[
          styles.filterChipLabel,
          selected ? styles.filterChipLabelSelected : null,
          { color: selected ? t.textInverse : t.textSecondary },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </PressableHighlight>
  );
}

/** Secondary destination in the compact row: glyph over a short label. */
function SecondaryNavItem({
  icon,
  label,
  accessibilityLabel,
  selected,
  testID,
  onPress,
}: {
  icon: ReactNode;
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  testID: string;
  onPress: () => void;
}) {
  const t = useTokens();
  const tap = useTap(onPress);
  return (
    <PressableHighlight
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: selected ?? false }}
      testID={testID}
      highlightInset="flush"
      highlightRadius={radius.card}
      style={styles.secondaryItem}
      {...tap}
    >
      {icon}
      <Text
        style={[styles.secondaryLabel, { color: t.textSecondary }]}
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
      >
        {label}
      </Text>
    </PressableHighlight>
  );
}

function NavRow({
  icon,
  label,
  onPress,
  selected,
  badge,
  accessibilityLabel,
  testID,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  /** Trailing unread count (the chat section). */
  badge?: ReactNode;
  accessibilityLabel?: string;
  /** The section on screen: a filled row, like the current thread. */
  selected?: boolean;
  testID?: string;
}) {
  const t = useTokens();
  const tap = useTap(onPress);
  return (
    <PressableHighlight
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? undefined : { selected }}
      testID={testID}
      highlightInset="flush"
      highlightRadius={radius.card}
      style={[styles.navRow, selected ? { backgroundColor: t.overlaySubtle } : null]}
      {...tap}
    >
      {icon}
      <Text
        style={[styles.navLabel, selected ? styles.navLabelSelected : null, { color: t.textBody }]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {badge}
    </PressableHighlight>
  );
}

/** The signed-in account at the drawer's foot; opens 我的. */
function AccountRow({
  name,
  label,
  selected,
  onPress,
}: {
  name: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useTokens();
  const tap = useTap(onPress);
  return (
    <PressableHighlight
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${name}`}
      accessibilityState={{ selected }}
      testID="drawer-me"
      highlightInset="flush"
      highlightRadius={radius.card}
      style={[styles.accountRow, selected ? { backgroundColor: t.overlaySubtle } : null]}
      {...tap}
    >
      <AgentAvatar name={name} size={32} fallbackTextSecondary={t.textSecondary} />
      <Text style={[styles.navLabel, { color: t.textBody }]} numberOfLines={1}>
        {name}
      </Text>
    </PressableHighlight>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    // iOS does not clip children by default; a row wider than the sheet would
    // otherwise draw over the scrim.
    overflow: 'hidden',
  },
  panelGlass: {
    flex: 1,
  },
  logoRow: {
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  searchWrap: {
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  menuList: {
    paddingHorizontal: 12,
    gap: 2,
  },
  hidden: {
    display: 'none',
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: layout.rowMinHeight,
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  navLabel: {
    ...typeScale.body,
    fontWeight: '500',
    flex: 1,
  },
  navLabelSelected: {
    fontWeight: '600',
  },
  navDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 12,
    marginVertical: 6,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
    paddingTop: 8,
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  accountRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: layout.rowMinHeight,
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  tasksSection: {
    // Design Frame 2147231496: section gap 4; rows carry their own rhythm.
    flex: 1,
    marginTop: 12,
    paddingHorizontal: 12,
    minHeight: 0,
  },
  tasksHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
  },
  tasksTitle: {
    ...typeScale.footnote,
  },
  tasksScroll: {
    flex: 1,
  },
  tasksScrollContent: {
    width: '100%',
    gap: 2,
    paddingBottom: 8,
  },
  sectionLabel: {
    ...typeScale.footnote,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 2,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 2,
  },
  secondaryItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: layout.hitTarget,
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  secondaryLabel: {
    ...typeScale.caption1,
  },
  newConversation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: layout.hitTarget,
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  newConversationLabel: {
    ...typeScale.callout,
    fontWeight: '600',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  filterChip: {
    minHeight: layout.hitTarget,
    justifyContent: 'center',
    borderRadius: radius.card,
    ...continuousCorners,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipLabel: {
    ...typeScale.footnote,
    fontWeight: '500',
  },
  filterChipLabelSelected: {
    fontWeight: '600',
  },
});
